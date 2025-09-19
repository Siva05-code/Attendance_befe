# app/schemas.py

from pydantic import BaseModel
from typing import Optional, List, Set
from datetime import date, datetime, time
from enum import Enum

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