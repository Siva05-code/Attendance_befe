# Attendance System

An **AI-powered Attendance System** built with **FastAPI (backend)** and a simple **HTML/JS frontend**.  
It uses **face recognition (InsightFace)** and a trained **ML model** to automate student/teacher attendance marking.

---

## Features

-  **User Authentication** (Student & Teacher login)  
-  **Teacher Dashboard** – View & manage attendance  
-  **Student Dashboard** – View attendance reports  
-  **Face Recognition** using InsightFace & ML model (`2023_27_AIML1.pickle`)  
-  **Database Integration** for users & attendance records  
-  **FastAPI Backend** with RESTful APIs  
-  **Frontend** built with HTML, CSS, and JavaScript  

---

## 📂 Project Structure

ATTENDANCE_SYSTEM/
│── backend/ # Backend (FastAPI + ML + DB)
│ ├── api/ # API endpoints
│ ├── add_user.py # Add new users
│ ├── database.py # DB connection & models
│ ├── decode.py # Face decoding utils
│ ├── dependencies.py # Dependency injection
│ ├── dummy_api_testing.py # API testing scripts
│ ├── main.py # Entry point (FastAPI app)
│ ├── models.py # SQLAlchemy models
│ ├── schemas.py # Pydantic schemas
│ ├── utils.py # Utility functions
│ └── 2023_27_AIML1.pickle # Trained ML model
│
│── frontend/ # Frontend (static HTML/JS)
│ ├── js/ # JavaScript files
│ ├── student/ # Student pages
│ ├── teacher/ # Teacher pages
│ ├── index.html # Homepage
│ └── login.html # Login page
│
│── requirements.txt # Python dependencies
│── README.md # Project documentation



## Installation & Setup

1. **Clone the repository**
2.**Create virtual environment**
python -m venv venv
source venv/bin/activate   # (Linux/Mac)
venv\Scripts\activate      # (Windows)
3.**Install dependencies**
pip install -r requirements.txt
4.**Run the backend**
cd backend
uvicorn main:app --reload
API will be available at 👉 http://127.0.0.1:8000
5.**Run the frontend**
Simply open frontend/index.html in your browser.

🛠 Tech Stack
Backend: FastAPI, SQLAlchemy, Pydantic

Frontend: HTML, CSS, JavaScript

Database: SQLite / PostgreSQL (configurable)

ML/AI: InsightFace, Pickle model

Author
Sivakarthick B
