# app/routers/student.py

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from backend import models
from backend.database import get_db
from backend.dependencies import get_current_user
from backend.utils import split_csv

router = APIRouter(
    prefix="/student",
    tags=["Student"]
)

@router.get("/{roll_no}/dashboard")
def student_dashboard(roll_no: str, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    if current_user.role != 'student' or current_user.username != roll_no:
        raise HTTPException(status_code=403, detail="Permission denied")
    
    class_infos = db.query(models.ClassInfo).filter(models.ClassInfo.roll_numbers.contains(roll_no)).all()
    subjects = [ci.subject for ci in class_infos]
    records = db.query(models.Attendance).filter(models.Attendance.subject.in_(subjects)).order_by(models.Attendance.date_time.desc(), models.Attendance.id.desc()).all()
    
    total_classes, present_classes = 0, 0
    recent_attendance = []
    
    for rec in records:
        present_rolls = set(split_csv(rec.present_roll_numbers))
        absent_rolls = set(split_csv(rec.absent_roll_numbers))
        if roll_no in present_rolls or roll_no in absent_rolls:
            total_classes += 1
            status = 'Present' if roll_no in present_rolls else 'Absent'
            if status == 'Present':
                present_classes += 1
            if len(recent_attendance) < 5:
                recent_attendance.append({"date": rec.date_time.date().isoformat(), "subject": rec.subject, "status": status})
                
    overall_attendance = round((present_classes / total_classes) * 100) if total_classes > 0 else 0
    return {
        "overall_attendance": overall_attendance,
        "attendance_overview": {"present": present_classes, "absent": total_classes - present_classes},
        "subjects": subjects,
        "recent_attendance": recent_attendance
    }

@router.get("/{roll_no}/report")
def student_report(roll_no: str, current_user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    if current_user.role != 'student' or current_user.username != roll_no:
        raise HTTPException(status_code=403, detail="Permission denied")
        
    class_infos = db.query(models.ClassInfo).filter(models.ClassInfo.roll_numbers.contains(roll_no)).all()
    subjects = [ci.subject for ci in class_infos]
    records = db.query(models.Attendance).filter(models.Attendance.subject.in_(subjects)).order_by(models.Attendance.date_time.desc()).all()
    
    history = []
    for rec in records:
        present_rolls = set(split_csv(rec.present_roll_numbers))
        absent_rolls = set(split_csv(rec.absent_roll_numbers))
        if roll_no not in present_rolls and roll_no not in absent_rolls:
            continue
        status = 'Present' if roll_no in present_rolls else 'Absent'
        history.append({
            "date": rec.date_time.date().isoformat(),
            "subject": rec.subject,
            "status": status,
            "period": rec.period or "N/A"
        })
    return {"attendance_history": history}