# app/dependencies.py

from fastapi import Depends, HTTPException, Security
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session

from .database import get_db
from .models import User

# Create a security scheme instance
security = HTTPBearer()

async def get_current_user(credentials: HTTPAuthorizationCredentials = Security(security), db: Session = Depends(get_db)) -> User:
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