from sqlalchemy import Column, Integer, String, DateTime, Text, TIMESTAMP, CheckConstraint
from sqlalchemy.dialects.postgresql import BYTEA
from datetime import datetime
from database import Base
from sqlalchemy.sql import func

class ClassInfo(Base):
    __tablename__ = "classes"
    id = Column(Integer, primary_key=True, index=True)
    subject = Column(String, nullable=False)
    roll_numbers = Column(String, nullable=False)

class Attendance(Base):
    __tablename__ = "attendence"
    id = Column(Integer, primary_key=True, index=True)
    subject = Column(String, nullable=False)
    period= Column(Integer, nullable=False)
    present_roll_numbers = Column(Text, nullable=False)
    absent_roll_numbers = Column(Text, nullable=False)
    original_image = Column(BYTEA, nullable=False)
    processed_image = Column(BYTEA, nullable=False)
    date_time = Column(DateTime, default=lambda: datetime.utcnow())

class User(Base):
    __tablename__ = 'users'

    id = Column(Integer, primary_key=True, autoincrement=True)
    role = Column(String(10), nullable=False)
    username = Column(String(50), unique=True, nullable=False)  # Make username non-nullable
    name = Column(String(100), nullable=False)  # Add `name` field
    password_hash = Column(Text, nullable=False)
    created_at = Column(TIMESTAMP, server_default=func.now())

    __table_args__ = (
        CheckConstraint("role IN ('student', 'teacher')", name='role_check'),
    )

    def __repr__(self):
        return f"<User(id={self.id}, role={self.role}, username={self.username}, name={self.name})>"




