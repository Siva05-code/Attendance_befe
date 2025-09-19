from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from werkzeug.security import generate_password_hash  # For password hashing
from models import Base, User  # Import your Base and User model
from database import engine

# Create tables (if not already created)
Base.metadata.create_all(engine)

# Create a session
Session = sessionmaker(bind=engine)
session = Session()

# for i in range(2,73):
#     if i<10:
#         new_user = User(
#             role='student',  # Must be 'student' or 'teacher' (enforced by CheckConstraint)
#             username='23AM001',
#             name='Aadhitya',
#             password_hash=generate_password_hash('12345678')  ) # Hash the password
#     else:
#         new_user = User(
#             role='student',  # Must be 'student' or 'teacher' (enforced by CheckConstraint)
#             username='23AM001',
#             name='Aadhitya',
#             password_hash=generate_password_hash('12345678'))
        
new_user = User(
        role='student',  # Must be 'student' or 'teacher' (enforced by CheckConstraint)
        username='23AM061',
        name='Sanjay S',
        password_hash=generate_password_hash('12345678')  ) # Hash the password
# Add user to session and commit
session.add(new_user)
session.commit()

# Print the newly added user
print(f"Added user: {new_user}")
