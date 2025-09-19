# app/main.py
import sys
import os

# This adds the parent directory (e.g., 'smart_attendance_project') to the Python path
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.api import auth, teacher, student, utility

# Create the FastAPI app instance
app = FastAPI(
    title="Smart Attendance API",
    version="1.0", # Version up!
    description="A professionally structured API for the Teacher/Student Attendance Portal."
)

# Add CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include all the routers
app.include_router(auth.router)
app.include_router(teacher.router)
app.include_router(student.router)
app.include_router(utility.router)

# Optional: Add a root endpoint for health checks
@app.get("/", tags=["Root"])
def read_root():
    return {"message": "Welcome to the Smart Attendance API!"}