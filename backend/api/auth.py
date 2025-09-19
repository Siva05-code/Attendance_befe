# app/routers/auth.py

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from werkzeug.security import check_password_hash

from backend import schemas, models
from backend.database import get_db
from backend.utils import split_csv

router = APIRouter(
    tags=["Auth"]
)

@router.post("/login", response_model=schemas.LoginResponse)
def login(data: schemas.LoginRequest, db: Session = Depends(get_db)):
    """Handles user login and returns a token and user data."""
    user = db.query(models.User).filter(models.User.username == data.username).first()
    if not user or not check_password_hash(user.password_hash, data.password):
        raise HTTPException(status_code=401, detail="Invalid username or password")

    token = f"jwt-token-for-{user.id}"
    
    subjects = []
    if user.role == 'teacher':
        subjects = sorted(list(set([s.subject for s in db.query(models.ClassInfo.subject).all()])))
    else:
        class_infos = db.query(models.ClassInfo.subject, models.ClassInfo.roll_numbers).all()
        subjects = [subj for subj, rolls in class_infos if user.username in split_csv(rolls)]
        
    user_data = schemas.UserDataResponse(
        id=user.id, role=user.role, name=user.name, subjects=subjects,
        rollNumber=user.username if user.role == 'student' else None
    )
    return schemas.LoginResponse(token=token, user=user_data)