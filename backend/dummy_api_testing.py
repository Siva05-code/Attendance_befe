import io
from datetime import date, datetime, time
from typing import Optional, List, Set
import traceback
from collections import defaultdict

import cv2
import numpy as np
from enum import Enum
from fastapi import FastAPI, File, UploadFile, Form, Depends, HTTPException, Header, Security # ✨ ADD Security
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import func
from werkzeug.security import check_password_hash
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

# Make sure your database.py, models.py, and decode.py are in the same directory
from database import get_db
from decode import recognize_faces
from models import ClassInfo, Attendance, User

# ==============================================================================
# 1. APP & MIDDLEWARE SETUP
# ==============================================================================
app = FastAPI(
    title="Smart Attendance API",
    version="2.4",
    description="A fully integrated API with robust error handling for the Teacher/Student Attendance Portal."
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# NEW: Create a security scheme instance
security = HTTPBearer()

# ==============================================================================
# 2. HELPER FUNCTIONS ...
# ==============================================================================
def split_csv(s: Optional[str]) -> List[str]:
    if not s: return []
    return [x.strip() for x in s.split(",") if x.strip()]

def join_csv(items: Set[str]) -> str:
    return ",".join(sorted(list(items)))
# ==============================================================================
# 3. PYDANTIC MODELS (SCHEMAS) ...
# ==============================================================================
class ImageType(str, Enum):
    original = "original"
    processed = "processed"

# --- Auth ---
class LoginRequest(BaseModel):
    username: str
    password: str

class UserDataResponse(BaseModel):
    id: int
    role: str
    name: str
    subjects: List[str]
    rollNumber: Optional[str] = None

class LoginResponse(BaseModel):
    token: str
    user: UserDataResponse

# --- Upload ---
class StudentResult(BaseModel):
    rollNumber: str
    name: str
    status: str # 'Present' or 'Absent'

class UploadResponse(BaseModel):
    attendanceId: int
    subject: str
    date: date
    period: int
    presentCount: int
    absentCount: int
    unknownFacesCount: int
    totalStudentsInImage: int
    allStudents: List[StudentResult]

# --- Class Management ---
class StudentDetail(BaseModel):
    rollNumber: str
    name: str

class AttendanceDetails(BaseModel):
    id: int
    period: int
    present: List[str]
    absent: List[str]
    originalImageUrl: str
    processedImageUrl: str

# --- Dashboard ---
class TodayStats(BaseModel):
    present: int
    absent: int
    totalClasses: int

class TodayClassDetail(BaseModel):
    subject: str
    period: int
    presentCount: int
    absentCount: int

class SubjectOverview(BaseModel):
    subject: str
    studentCount: int

class Activity(BaseModel):
    type: str
    description: str
    timestamp: datetime

# --- Reports & Summary ---
class DailyTrendData(BaseModel):
    date: date
    attendancePercentage: float

class SubjectComparisonData(BaseModel):
    subject: str
    attendancePercentage: float

class ReportDateRange(BaseModel):
    start_date: date
    end_date: date

class DetailedReportRequest(BaseModel):
    subject: str
    start_date: date
    end_date: date

class StudentReportData(BaseModel):
    name: str
    rollNumber: str
    totalClasses: int
    attended: int
    missed: int
    attendancePercentage: float

class DetailedReportResponse(BaseModel):
    student_reports: List[StudentReportData]
    daily_trends: List[DailyTrendData]

class ClassSummary(BaseModel):
    subject: str
    time: str
    period: int 
    totalStudents: int
    present: int
    absent: int
    attendancePercentage: float

class DailySummaryResponse(BaseModel):
    totalStudents: int
    totalPresent: int
    totalAbsent: int
    overallAttendanceRate: float
    classes: List[ClassSummary]
# ==============================================================================
# 4. AUTHENTICATION
# ==============================================================================
#  UPDATED: The dependency now uses the security scheme
async def get_current_user(credentials: HTTPAuthorizationCredentials = Security(security), db: Session = Depends(get_db)):
    """Authentication dependency. Validates the token and returns the user."""
    token = credentials.credentials
    expected_prefix = "jwt-token-for-"

    if not token.startswith(expected_prefix):
        raise HTTPException(status_code=401, detail="Invalid token format")
    try:
        user_id_str = token.replace(expected_prefix, "")
        user_id = int(user_id_str)
        user = db.query(User).filter(User.id == user_id).first()
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        return user
    except (ValueError, TypeError):
        raise HTTPException(status_code=401, detail="Invalid token")

@app.post("/login", response_model=LoginResponse, tags=["Auth"])
def login(data: LoginRequest, db: Session = Depends(get_db)):
    """Handles user login and returns a token and user data."""
    user = db.query(User).filter(User.username == data.username).first()
    if not user or not check_password_hash(user.password_hash, data.password):
        raise HTTPException(status_code=401, detail="Invalid username or password")

    token = f"jwt-token-for-{user.id}"
    
    subjects = []
    if user.role == 'teacher':
        subjects = sorted(list(set([s.subject for s in db.query(ClassInfo.subject).all()])))
    else:
        class_infos = db.query(ClassInfo.subject, ClassInfo.roll_numbers).all()
        subjects = [subj for subj, rolls in class_infos if user.username in split_csv(rolls)]
        
    user_data = UserDataResponse(
        id=user.id, role=user.role, name=user.name, subjects=subjects,
        rollNumber=user.username if user.role == 'student' else None
    )
    return LoginResponse(token=token, user=user_data)

# ==============================================================================
# 5. TEACHER ENDPOINTS
# ==============================================================================
@app.post("/upload", response_model=UploadResponse, tags=["Teacher - Attendance"])
async def upload_photo(
    subject: str = Form(...),
    date: date = Form(...),
    period: int = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Handles attendance photo upload with robust error handling.
    """
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")

    # Use func.date() to check if a record already exists
    if db.query(Attendance).filter(
        func.date(Attendance.date_time) == date,
        Attendance.period == period
    ).first():
        raise HTTPException(status_code=409, detail=f"Attendance for Period {period} on {date} already exists.")

    class_info = db.query(ClassInfo).filter_by(subject=subject).first()
    if not class_info:
        raise HTTPException(status_code=404, detail="No student roster found for this subject")

    try:
        full_roll_list: Set[str] = set(split_csv(class_info.roll_numbers))
        image_data = await file.read()

        # --- Face Recognition Logic ---
        np_arr = np.frombuffer(image_data, np.uint8)
        image = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        if image is None:
            raise HTTPException(status_code=400, detail="Invalid image file. Could not decode.")
            
        processed_image, recognized_rolls_list = recognize_faces(image)
        _, processed_buf = cv2.imencode(".jpg", processed_image)

        # --- Calculate Attendance Sets ---
        recognized_set = set(recognized_rolls_list)
        present_set = recognized_set.intersection(full_roll_list)
        absent_set = full_roll_list - present_set
        unknown_faces_count = len(recognized_set - full_roll_list)
        total_students_in_image = len(present_set) + unknown_faces_count

        # Combine the user-provided date with the current time
        current_time = datetime.utcnow().time()
        full_datetime = datetime.combine(date, current_time)

        # --- Save to Database ---
        attendance = Attendance(
            subject=subject,
            date_time=full_datetime, 
            period=period,
            present_roll_numbers=join_csv(present_set),
            absent_roll_numbers=join_csv(absent_set),
            original_image=image_data,
            processed_image=processed_buf.tobytes()
        )
        db.add(attendance)
        db.commit()
        db.refresh(attendance)

        # --- Build Unified Student List for Response ---
        all_enrolled_users = db.query(User).filter(User.username.in_(full_roll_list)).all()
        student_map = {u.username: u.name for u in all_enrolled_users}

        unified_student_list = []
        for roll in sorted(list(full_roll_list)):
            status = "Present" if roll in present_set else "Absent"
            unified_student_list.append({
                "rollNumber": roll,
                "name": student_map.get(roll, "Unknown Student"),
                "status": status
            })

        # --- Prepare and Return New Response Structure ---
        return {
            "attendanceId": attendance.id,
            "subject": subject,
            "date": date,
            "period": period,
            "presentCount": len(present_set),
            "absentCount": len(absent_set),
            "unknownFacesCount": unknown_faces_count,
            "totalStudentsInImage": total_students_in_image,
            "allStudents": unified_student_list
        }

    except Exception as e:
        print(f"An error occurred during upload: {e}")
        traceback.print_exc()
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail=f"An internal error occurred: {str(e)}"
        )

@app.get("/attendance/details", response_model=AttendanceDetails, tags=["Teacher - Class Management"])
def get_attendance_details(subject: str, date: date, period: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    record = db.query(Attendance).filter_by(subject=subject, date_time=date, period=period).first()
    if not record:
        raise HTTPException(status_code=404, detail="Attendance record not found.")
    return {
        "id": record.id, "period": record.period,
        "present": split_csv(record.present_roll_numbers),
        "absent": split_csv(record.absent_roll_numbers),
        "originalImageUrl": f"/attendance/{record.id}/image?img_type=original",
        "processedImageUrl": f"/attendance/{record.id}/image?img_type=processed"
    }

@app.put("/attendance/{attendance_id}/update", tags=["Teacher - Class Management"])
def update_attendance(
    attendance_id: int, add_present: str = Form(""), remove_present: str = Form(""),
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    record = db.query(Attendance).get(attendance_id)
    if not record:
        raise HTTPException(status_code=404, detail="Attendance record not found")
    class_info = db.query(ClassInfo).filter_by(subject=record.subject).first()
    if not class_info:
         raise HTTPException(status_code=404, detail="No class roster found for this subject")
    full_roll_list = set(split_csv(class_info.roll_numbers))
    present_set = set(split_csv(record.present_roll_numbers))
    present_set.update(split_csv(add_present))
    present_set.difference_update(split_csv(remove_present))
    present_set &= full_roll_list
    absent_set = full_roll_list - present_set
    record.present_roll_numbers = join_csv(present_set)
    record.absent_roll_numbers = join_csv(absent_set)
    db.commit()
    return {"detail": "Attendance updated successfully", "attendance_id": record.id}

@app.get("/attendance/periods-for-day", response_model=dict, tags=["Teacher - Class Management"])
def get_periods_for_day(subject: str, date: date, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    records = db.query(Attendance.period).filter_by(subject=subject, date_time=date).distinct().order_by(Attendance.period).all()
    return {"periods": [r.period for r in records]}

@app.get("/class/{subject}/student-details", response_model=List[StudentDetail], tags=["Teacher - Class Management"])
def get_student_details_for_class(subject: str, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    class_info = db.query(ClassInfo).filter_by(subject=subject).first()
    if not class_info:
        return []
    roll_numbers = split_csv(class_info.roll_numbers)
    users = db.query(User.username, User.name).filter(User.username.in_(roll_numbers)).all()
    user_map = {username: name for username, name in users}
    return sorted([{"rollNumber": r, "name": user_map.get(r, "Unnamed Student")} for r in roll_numbers], key=lambda x: x['rollNumber'])

@app.get("/attendance/summary/today", response_model=List[TodayClassDetail], tags=["Teacher - Dashboard"])
def get_today_summary(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
        
    records = db.query(Attendance).filter(Attendance.date_time == date.today()).order_by(Attendance.period).all()
    
    summary_list = []
    for rec in records:
        summary_list.append({
            "subject": rec.subject,
            "period": rec.period,
            "presentCount": len(split_csv(rec.present_roll_numbers)),
            "absentCount": len(split_csv(rec.absent_roll_numbers)),
        })
    return summary_list

@app.get("/teacher/subjects-overview", response_model=List[SubjectOverview], tags=["Teacher - Dashboard"])
def get_subjects_overview(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    subjects = db.query(ClassInfo.subject, ClassInfo.roll_numbers).all()
    return sorted([{"subject": s, "studentCount": len(split_csv(r))} for s, r in subjects], key=lambda x: x['subject'])

@app.get("/activity/recent", response_model=List[Activity], tags=["Teacher - Dashboard"])
def get_recent_activity(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    records = db.query(Attendance).order_by(Attendance.id.desc()).limit(5).all()
    return [{"type": 'upload', "description": f"Attendance for {rec.subject} (Period {rec.period}) marked.", "timestamp": datetime.combine(rec.date_time, time(8,0))} for rec in records]

@app.get("/attendance/summary/{when}", response_model=DailySummaryResponse, tags=["Teacher - Reports"])
def get_date_summary(when: date, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    records = db.query(Attendance).filter_by(date_time=when).all()
    class_summaries = []
    total_present, total_students = 0, 0
    for rec in records:
        present_count = len(split_csv(rec.present_roll_numbers))
        absent_count = len(split_csv(rec.absent_roll_numbers))
        class_total = present_count + absent_count
        total_present += present_count
        total_students += class_total
        class_summaries.append({
            "subject": rec.subject,
            "time": f"Period {rec.period}",
            "period": rec.period,  
            "totalStudents": class_total,
            "present": present_count,
            "absent": absent_count,
            "attendancePercentage": round(present_count / class_total * 100) if class_total > 0 else 0
        })
    overall_rate = round(total_present / total_students * 100) if total_students > 0 else 0
    return {
        "totalStudents": total_students,
        "totalPresent": total_present,
        "totalAbsent": total_students - total_present,
        "overallAttendanceRate": overall_rate,
        "classes": class_summaries
    }

@app.post("/reports/subject-comparison", response_model=List[SubjectComparisonData], tags=["Teacher - Reports"])
def get_subject_comparison_report(req: ReportDateRange, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    
    records = db.query(Attendance).filter(Attendance.date_time.between(req.start_date, req.end_date)).all()
    
    subject_stats = defaultdict(lambda: {'present': 0, 'total': 0})
    for rec in records:
        present_count = len(split_csv(rec.present_roll_numbers))
        total_count = present_count + len(split_csv(rec.absent_roll_numbers))
        subject_stats[rec.subject]['present'] += present_count
        subject_stats[rec.subject]['total'] += total_count

    comparison_data = []
    for subject, stats in subject_stats.items():
        percentage = round(stats['present'] / stats['total'] * 100) if stats['total'] > 0 else 0
        comparison_data.append({"subject": subject, "attendancePercentage": percentage})

    return sorted(comparison_data, key=lambda x: x['subject'])

@app.post("/reports/detailed", response_model=DetailedReportResponse, tags=["Teacher - Reports"])
def get_detailed_report(req: DetailedReportRequest, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")

    # --- Student Reports (existing logic) ---
    class_info = db.query(ClassInfo).filter_by(subject=req.subject).first()
    if not class_info:
        raise HTTPException(status_code=404, detail="Subject not found")
    roll_numbers = split_csv(class_info.roll_numbers)
    users = db.query(User).filter(User.username.in_(roll_numbers)).all()
    records = db.query(Attendance).filter(Attendance.subject == req.subject, Attendance.date_time.between(req.start_date, req.end_date)).all()
    report_data = {u.username: {"attended": 0, "name": u.name} for u in users}
    
    # --- Daily Trends (new logic) ---
    daily_stats = defaultdict(lambda: {'present': 0, 'total': 0})

    for rec in records:
        present_set = set(split_csv(rec.present_roll_numbers))
        absent_set = set(split_csv(rec.absent_roll_numbers))
        
        daily_stats[rec.date_time]['present'] += len(present_set)
        daily_stats[rec.date_time]['total'] += len(present_set) + len(absent_set)

        for roll in report_data:
            if roll in present_set:
                report_data[roll]["attended"] += 1
    
    total_classes = len(records)
    student_reports = [{"rollNumber": roll, "name": data["name"], "totalClasses": total_classes, "attended": data["attended"], "missed": total_classes - data["attended"], "attendancePercentage": round(data["attended"] / total_classes * 100) if total_classes > 0 else 0} for roll, data in report_data.items()]
    
    daily_trends = []
    for day, stats in daily_stats.items():
        percentage = round(stats['present'] / stats['total'] * 100) if stats['total'] > 0 else 0
        daily_trends.append({"date": day, "attendancePercentage": percentage})

    return {
        "student_reports": sorted(student_reports, key=lambda x: x['rollNumber']),
        "daily_trends": sorted(daily_trends, key=lambda x: x['date'])
    }

@app.post("/reports/overall", response_model=List[StudentReportData], tags=["Teacher - Reports"])
def get_overall_student_report(req: ReportDateRange, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")

    # Get all students and attendance records in the date range
    all_students = db.query(User).filter(User.role == 'student').all()
    records = db.query(Attendance).filter(Attendance.date_time.between(req.start_date, req.end_date)).all()

    # Initialize stats for each student
    student_stats = {
        s.username: {"name": s.name, "attended": 0, "total": 0} for s in all_students
    }

    # Process each attendance record
    for rec in records:
        present_rolls = split_csv(rec.present_roll_numbers)
        absent_rolls = split_csv(rec.absent_roll_numbers)
        class_roster = present_rolls + absent_rolls

        for roll in class_roster:
            if roll in student_stats:
                student_stats[roll]['total'] += 1
                if roll in present_rolls:
                    student_stats[roll]['attended'] += 1
    
    # Compile the final report
    final_report = []
    for roll, stats in student_stats.items():
        total_classes = stats['total']
        if total_classes > 0: # Only include students with classes in the date range
            attended = stats['attended']
            percentage = round(attended / total_classes * 100) if total_classes > 0 else 0
            final_report.append({
                "rollNumber": roll,
                "name": stats['name'],
                "totalClasses": total_classes,
                "attended": attended,
                "missed": total_classes - attended,
                "attendancePercentage": percentage
            })

    return sorted(final_report, key=lambda x: x['rollNumber'])

# ==============================================================================
# 6. STUDENT ENDPOINTS
# ==============================================================================
@app.get("/student/{roll_no}/dashboard", tags=["Student"])
def student_dashboard(roll_no: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if current_user.role != 'student' or current_user.username != roll_no:
        raise HTTPException(status_code=403, detail="Permission denied")
    class_infos = db.query(ClassInfo).filter(ClassInfo.roll_numbers.contains(roll_no)).all()
    subjects = [ci.subject for ci in class_infos]
    records = db.query(Attendance).filter(Attendance.subject.in_(subjects)).order_by(Attendance.date_time.desc(), Attendance.id.desc()).all()
    total_classes, present_classes, recent_attendance = 0, 0, []
    for rec in records:
        present_rolls = set(split_csv(rec.present_roll_numbers))
        absent_rolls = set(split_csv(rec.absent_roll_numbers))
        if roll_no in present_rolls or roll_no in absent_rolls:
            total_classes += 1
            status = 'Present' if roll_no in present_rolls else 'Absent'
            if status == 'Present':
                present_classes += 1
            if len(recent_attendance) < 5:
                recent_attendance.append({"date": rec.date_time.isoformat(), "subject": rec.subject, "status": status})
    overall_attendance = round((present_classes / total_classes * 100)) if total_classes > 0 else 0
    return {
        "overall_attendance": overall_attendance,
        "attendance_overview": {"present": present_classes, "absent": total_classes - present_classes},
        "subjects": subjects, "recent_attendance": recent_attendance
    }

@app.get("/student/{roll_no}/report", tags=["Student"])
def student_report(roll_no: str, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if current_user.role != 'student' or current_user.username != roll_no:
        raise HTTPException(status_code=403, detail="Permission denied")
    class_infos = db.query(ClassInfo).filter(ClassInfo.roll_numbers.contains(roll_no)).all()
    subjects = [ci.subject for ci in class_infos]
    records = db.query(Attendance).filter(Attendance.subject.in_(subjects)).order_by(Attendance.date_time.desc()).all()
    history = []
    for rec in records:
        present_rolls = set(split_csv(rec.present_roll_numbers))
        absent_rolls = set(split_csv(rec.absent_roll_numbers))
        if roll_no not in present_rolls and roll_no not in absent_rolls:
            continue
        status = 'Present' if roll_no in present_rolls else 'Absent'
        history.append({"date": rec.date_time.isoformat(), "subject": rec.subject, "status": status, "period": rec.period or "N/A"})
    return {"attendance_history": history}

# ==============================================================================
# 7. UTILITY ENDPOINTS
# ==============================================================================
@app.get("/attendance/{attendance_id}/image", tags=["Utility"])
def get_attendance_image(attendance_id: int, img_type: ImageType, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    record = db.query(Attendance).get(attendance_id)
    if not record:
        raise HTTPException(status_code=404, detail="Record not found")
    image_data = record.original_image if img_type == ImageType.original else record.processed_image
    if not image_data:
         raise HTTPException(status_code=404, detail="Image data not found")
    return StreamingResponse(io.BytesIO(image_data), media_type="image/jpeg")
