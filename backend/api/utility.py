# app/routers/utility.py

import io
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from backend import models, schemas
from backend.database import get_db
from backend.dependencies import get_current_user

router = APIRouter(
    tags=["Utility"]
)

@router.get("/attendance/{attendance_id}/image", response_class=StreamingResponse)
def get_attendance_image(
    attendance_id: int,
    img_type: schemas.ImageType,
    db: Session = Depends(get_db),
    # current_user is included to protect the endpoint, but not used directly.
    current_user: models.User = Depends(get_current_user)
):
    record = db.query(models.Attendance).get(attendance_id)
    if not record:
        raise HTTPException(status_code=404, detail="Record not found")
        
    image_data = record.original_image if img_type == schemas.ImageType.original else record.processed_image
    if not image_data:
        raise HTTPException(status_code=404, detail="Image data not found")
        
    return StreamingResponse(io.BytesIO(image_data), media_type="image/jpeg")