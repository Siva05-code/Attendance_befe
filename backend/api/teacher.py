# app/routers/teacher.py

import traceback
from collections import defaultdict
from datetime import date, datetime, time

import cv2
import numpy as np
from fastapi import (APIRouter, Depends, File, Form, HTTPException,
                     UploadFile)
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend import models, schemas
from backend.database import get_db
from backend.decode import recognize_faces
from backend.dependencies import get_current_user
from backend.utils import join_csv, split_csv

router = APIRouter()

# ==============================================================================
# TEACHER - ATTENDANCE & CLASS MANAGEMENT
# ==============================================================================
@router.post("/upload", response_model=schemas.UploadResponse, tags=["Teacher - Attendance"])
async def upload_photo(
    subject: str = Form(...),
    date: date = Form(...),
    period: int = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    """
    Handles attendance photo upload with robust error handling.
    """
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")

    if db.query(models.Attendance).filter(
        func.date(models.Attendance.date_time) == date,
        models.Attendance.period == period,
    ).first():
        raise HTTPException(status_code=409, detail=f"Attendance for Period {period} on {date} already exists.")

    class_info = db.query(models.ClassInfo).filter_by(subject=subject).first()
    if not class_info:
        raise HTTPException(status_code=404, detail="No student roster found for this subject")

    try:
        full_roll_list: set[str] = set(split_csv(class_info.roll_numbers))
        image_data = await file.read()

        np_arr = np.frombuffer(image_data, np.uint8)
        image = cv2.imdecode(np_arr, cv2.IMREAD_COLOR)
        if image is None:
            raise HTTPException(status_code=400, detail="Invalid image file. Could not decode.")
            
        processed_image, recognized_rolls_list = recognize_faces(image)
        _, processed_buf = cv2.imencode(".jpg", processed_image)

        recognized_set = set(recognized_rolls_list)
        present_set = recognized_set.intersection(full_roll_list)
        absent_set = full_roll_list - present_set
        unknown_faces_count = len(recognized_set - full_roll_list)
        total_students_in_image = len(present_set) + unknown_faces_count

        full_datetime = datetime.combine(date, datetime.utcnow().time())

        attendance = models.Attendance(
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

        all_enrolled_users = db.query(models.User).filter(models.User.username.in_(full_roll_list)).all()
        student_map = {u.username: u.name for u in all_enrolled_users}

        unified_student_list = [
            schemas.StudentResult(
                rollNumber=roll,
                name=student_map.get(roll, "Unknown Student"),
                status="Present" if roll in present_set else "Absent"
            ) for roll in sorted(list(full_roll_list))
        ]

        return schemas.UploadResponse(
            attendanceId=attendance.id,
            subject=subject,
            date=date,
            period=period,
            presentCount=len(present_set),
            absentCount=len(absent_set),
            unknownFacesCount=unknown_faces_count,
            totalStudentsInImage=total_students_in_image,
            allStudents=unified_student_list
        )

    except Exception as e:
        print(f"An error occurred during upload: {e}")
        traceback.print_exc()
        db.rollback()
        raise HTTPException(status_code=500, detail=f"An internal error occurred: {str(e)}")

@router.get("/attendance/details", response_model=schemas.AttendanceDetails, tags=["Teacher - Class Management"])
def get_attendance_details(subject: str, date: date, period: int, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    # This endpoint logic has a potential bug: it filters by `date_time=date`, which will rarely match.
    # It should filter on the date part of the datetime field.
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    
    record = db.query(models.Attendance).filter(
        models.Attendance.subject == subject,
        func.date(models.Attendance.date_time) == date,
        models.Attendance.period == period
    ).first()

    if not record:
        raise HTTPException(status_code=404, detail="Attendance record not found.")
        
    return schemas.AttendanceDetails(
        id=record.id,
        period=record.period,
        present=split_csv(record.present_roll_numbers),
        absent=split_csv(record.absent_roll_numbers),
        originalImageUrl=f"/attendance/{record.id}/image?img_type=original",
        processedImageUrl=f"/attendance/{record.id}/image?img_type=processed"
    )

@router.put("/attendance/{attendance_id}/update", tags=["Teacher - Class Management"])
def update_attendance(
    attendance_id: int,
    add_present: str = Form(""),
    remove_present: str = Form(""),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user)
):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    record = db.query(models.Attendance).get(attendance_id)
    if not record:
        raise HTTPException(status_code=404, detail="Attendance record not found")
    
    class_info = db.query(models.ClassInfo).filter_by(subject=record.subject).first()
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

@router.get("/attendance/periods-for-day", response_model=dict, tags=["Teacher - Class Management"])
def get_periods_for_day(subject: str, date: date, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    
    records = db.query(models.Attendance.period).filter(
        models.Attendance.subject == subject,
        func.date(models.Attendance.date_time) == date
    ).distinct().order_by(models.Attendance.period).all()
    
    return {"periods": [r.period for r in records]}

@router.get("/class/{subject}/student-details", response_model=list[schemas.StudentDetail], tags=["Teacher - Class Management"])
def get_student_details_for_class(subject: str, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    
    class_info = db.query(models.ClassInfo).filter_by(subject=subject).first()
    if not class_info:
        return []
        
    roll_numbers = split_csv(class_info.roll_numbers)
    users = db.query(models.User.username, models.User.name).filter(models.User.username.in_(roll_numbers)).all()
    user_map = {username: name for username, name in users}
    
    student_details = [
        schemas.StudentDetail(rollNumber=r, name=user_map.get(r, "Unnamed Student")) for r in roll_numbers
    ]
    return sorted(student_details, key=lambda x: x.rollNumber)

# ==============================================================================
# TEACHER - DASHBOARD
# ==============================================================================

@router.get("/attendance/summary/today", response_model=list[schemas.TodayClassDetail], tags=["Teacher - Dashboard"])
def get_today_summary(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
        
    records = db.query(models.Attendance).filter(func.date(models.Attendance.date_time) == date.today()).order_by(models.Attendance.period).all()
    
    return [
        schemas.TodayClassDetail(
            subject=rec.subject,
            period=rec.period,
            presentCount=len(split_csv(rec.present_roll_numbers)),
            absentCount=len(split_csv(rec.absent_roll_numbers)),
        ) for rec in records
    ]

@router.get("/teacher/subjects-overview", response_model=list[schemas.SubjectOverview], tags=["Teacher - Dashboard"])
def get_subjects_overview(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    
    subjects = db.query(models.ClassInfo.subject, models.ClassInfo.roll_numbers).all()
    overview = [
        schemas.SubjectOverview(subject=s, studentCount=len(split_csv(r))) for s, r in subjects
    ]
    return sorted(overview, key=lambda x: x.subject)

@router.get("/activity/recent", response_model=list[schemas.Activity], tags=["Teacher - Dashboard"])
def get_recent_activity(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
        
    records = db.query(models.Attendance).order_by(models.Attendance.id.desc()).limit(5).all()
    return [
        schemas.Activity(
            type='upload',
            description=f"Attendance for {rec.subject} (Period {rec.period}) marked.",
            timestamp=rec.date_time
        ) for rec in records
    ]

# ==============================================================================
# TEACHER - REPORTS
# ==============================================================================

@router.get("/attendance/summary/{when}", response_model=schemas.DailySummaryResponse, tags=["Teacher - Reports"])
def get_date_summary(when: date, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    
    records = db.query(models.Attendance).filter(func.date(models.Attendance.date_time) == when).all()
    
    class_summaries = []
    total_present, total_students = 0, 0
    
    for rec in records:
        present_count = len(split_csv(rec.present_roll_numbers))
        absent_count = len(split_csv(rec.absent_roll_numbers))
        class_total = present_count + absent_count
        
        total_present += present_count
        total_students += class_total
        
        class_summaries.append(schemas.ClassSummary(
            subject=rec.subject,
            time=f"Period {rec.period}",
            period=rec.period,
            totalStudents=class_total,
            present=present_count,
            absent=absent_count,
            attendancePercentage=round((present_count / class_total) * 100) if class_total > 0 else 0
        ))
        
    overall_rate = round((total_present / total_students) * 100) if total_students > 0 else 0
    return schemas.DailySummaryResponse(
        totalStudents=total_students,
        totalPresent=total_present,
        totalAbsent=total_students - total_present,
        overallAttendanceRate=overall_rate,
        classes=class_summaries
    )

@router.post("/reports/subject-comparison", response_model=list[schemas.SubjectComparisonData], tags=["Teacher - Reports"])
def get_subject_comparison_report(req: schemas.ReportDateRange, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")
    
    records = db.query(models.Attendance).filter(func.date(models.Attendance.date_time).between(req.start_date, req.end_date)).all()
    
    subject_stats = defaultdict(lambda: {'present': 0, 'total': 0})
    for rec in records:
        present_count = len(split_csv(rec.present_roll_numbers))
        total_count = present_count + len(split_csv(rec.absent_roll_numbers))
        subject_stats[rec.subject]['present'] += present_count
        subject_stats[rec.subject]['total'] += total_count

    comparison_data = [
        schemas.SubjectComparisonData(
            subject=subject,
            attendancePercentage=round((stats['present'] / stats['total']) * 100) if stats['total'] > 0 else 0
        ) for subject, stats in subject_stats.items()
    ]

    return sorted(comparison_data, key=lambda x: x.subject)

@router.post("/reports/detailed", response_model=schemas.DetailedReportResponse, tags=["Teacher - Reports"])
def get_detailed_report(req: schemas.DetailedReportRequest, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")

    class_info = db.query(models.ClassInfo).filter_by(subject=req.subject).first()
    if not class_info:
        raise HTTPException(status_code=404, detail="Subject not found")
        
    roll_numbers = split_csv(class_info.roll_numbers)
    users = db.query(models.User).filter(models.User.username.in_(roll_numbers)).all()
    records = db.query(models.Attendance).filter(
        models.Attendance.subject == req.subject,
        func.date(models.Attendance.date_time).between(req.start_date, req.end_date)
    ).all()
    
    report_data = {u.username: {"attended": 0, "name": u.name} for u in users}
    daily_stats = defaultdict(lambda: {'present': 0, 'total': 0})

    for rec in records:
        present_set = set(split_csv(rec.present_roll_numbers))
        absent_set = set(split_csv(rec.absent_roll_numbers))
        
        rec_date = rec.date_time.date()
        daily_stats[rec_date]['present'] += len(present_set)
        daily_stats[rec_date]['total'] += len(present_set) + len(absent_set)

        for roll in report_data:
            if roll in present_set:
                report_data[roll]["attended"] += 1
    
    total_classes = len(records)
    student_reports = [
        schemas.StudentReportData(
            rollNumber=roll,
            name=data["name"],
            totalClasses=total_classes,
            attended=data["attended"],
            missed=total_classes - data["attended"],
            attendancePercentage=round((data["attended"] / total_classes) * 100) if total_classes > 0 else 0
        ) for roll, data in report_data.items()
    ]
    
    daily_trends = [
        schemas.DailyTrendData(
            date=day,
            attendancePercentage=round((stats['present'] / stats['total']) * 100) if stats['total'] > 0 else 0
        ) for day, stats in daily_stats.items()
    ]

    return schemas.DetailedReportResponse(
        student_reports=sorted(student_reports, key=lambda x: x.rollNumber),
        daily_trends=sorted(daily_trends, key=lambda x: x.date)
    )

@router.post("/reports/overall", response_model=list[schemas.StudentReportData], tags=["Teacher - Reports"])
def get_overall_student_report(req: schemas.ReportDateRange, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    if current_user.role != 'teacher':
        raise HTTPException(status_code=403, detail="Permission denied")

    all_students = db.query(models.User).filter(models.User.role == 'student').all()
    records = db.query(models.Attendance).filter(func.date(models.Attendance.date_time).between(req.start_date, req.end_date)).all()

    student_stats = {s.username: {"name": s.name, "attended": 0, "total": 0} for s in all_students}

    for rec in records:
        present_rolls = split_csv(rec.present_roll_numbers)
        class_roster = set(present_rolls + split_csv(rec.absent_roll_numbers))

        for roll in class_roster:
            if roll in student_stats:
                student_stats[roll]['total'] += 1
                if roll in present_rolls:
                    student_stats[roll]['attended'] += 1
    
    final_report = [
        schemas.StudentReportData(
            rollNumber=roll,
            name=stats['name'],
            totalClasses=stats['total'],
            attended=stats['attended'],
            missed=stats['total'] - stats['attended'],
            attendancePercentage=round((stats['attended'] / stats['total']) * 100) if stats['total'] > 0 else 0
        ) for roll, stats in student_stats.items() if stats['total'] > 0
    ]

    return sorted(final_report, key=lambda x: x.rollNumber)