from pydantic import BaseModel, Field, ConfigDict
from typing import Optional, List
from datetime import datetime

class ContactBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    phone: str = Field(..., min_length=1, max_length=20)
    email: Optional[str] = Field(None, max_length=150)
    relationship: str = Field("Friend", max_length=50)
    notify_sms: bool = True
    notify_email: bool = True
    notify_whatsapp: bool = True

class ContactCreate(ContactBase):
    pass

class ContactUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    phone: Optional[str] = Field(None, min_length=1, max_length=20)
    email: Optional[str] = Field(None, max_length=150)
    relationship: Optional[str] = Field(None, max_length=50)
    notify_sms: Optional[bool] = None
    notify_email: Optional[bool] = None
    notify_whatsapp: Optional[bool] = None

class ContactResponse(ContactBase):
    id: str
    user_id: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

class CodeRequest(BaseModel):
    identifier: str = Field(..., max_length=150)  # email address or phone number

class CodeVerify(CodeRequest):
    code: str = Field(..., pattern=r"^\d{6}$")
    name: Optional[str] = Field(None, max_length=100)

class UserUpdateRequest(BaseModel):
    # phone and email are verified identities and cannot be edited here
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    avatar_url: Optional[str] = Field(None, max_length=300, pattern=r"^https://")
    normal_pin: Optional[str] = Field(None, pattern=r"^\d{4,8}$")
    duress_pin: Optional[str] = Field(None, pattern=r"^\d{4,8}$")
    check_in_timeout: Optional[int] = Field(None, ge=10, le=600)
    shake_sensitivity: Optional[str] = Field(None, pattern=r"^(low|medium|high)$")
    voice_keyword: Optional[str] = Field(None, max_length=50)
    auto_share_trips: Optional[bool] = None
    language: Optional[str] = Field(None, pattern=r"^(en|hi)$")
    data_retention_days: Optional[int] = Field(None, ge=1, le=30)
    expo_push_token: Optional[str] = Field(None, max_length=200)

class UserResponse(BaseModel):
    id: str
    phone: Optional[str] = None
    name: str
    email: Optional[str] = None
    avatar_url: Optional[str] = None
    check_in_timeout: int
    shake_sensitivity: str
    voice_keyword: str
    auto_share_trips: bool
    language: str
    data_retention_days: int
    is_volunteer: bool
    volunteer_available: bool
    volunteer_verified: bool
    contacts: List[ContactResponse] = []
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

class SessionResponse(BaseModel):
    token: str
    user: UserResponse
