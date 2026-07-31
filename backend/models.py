from sqlalchemy import Column, Integer, String, Float, DateTime, Boolean, JSON
from sqlalchemy.sql import func
from database import Base

class FacilityLoad(Base):
    """
    Represents the simulated or real-time load of a facility (Hospital, Police, Fire).
    """
    __tablename__ = "facility_loads"

    id = Column(String, primary_key=True, index=True) # e.g. 'node/12345' from Overpass
    name = Column(String, index=True)
    facility_type = Column(String, index=True)
    load_percentage = Column(Integer, default=0)
    available_units = Column(Integer, default=0)
    latitude = Column(Float)
    longitude = Column(Float)
    last_updated = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    is_simulated = Column(Boolean, default=True)


class EmergencyEvent(Base):
    """
    Logs incoming emergency requests and their triage results for reporting and training.
    """
    __tablename__ = "emergency_events"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    description = Column(String)
    latitude = Column(Float)
    longitude = Column(Float)
    predicted_category = Column(String, index=True)
    severity_score = Column(Float)
    confidence = Column(Float)
    dispatched_facility_id = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    # Can store the raw model output for later retraining
    raw_analysis = Column(JSON, nullable=True)
