import os
import asyncio
from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import math

from triage import TriageEngine
from overpass import fetch_nearby_services
from simulation import generate_simulated_load, facilities_cache
from database import engine, AsyncSessionLocal
from models import Base, EmergencyEvent

# Initialize Triage Engine
triage_engine = TriageEngine()

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Create Postgres tables if they don't exist
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        print("Database schema created successfully.")
    except Exception as e:
        print(f"Warning: Could not connect to Postgres database. Proceeding with cache mode. ({e})")

    # Start the background simulated load generator
    task = asyncio.create_task(generate_simulated_load())
    yield
    # Clean up on shutdown
    task.cancel()

app = FastAPI(title="RapidAid API", description="AI-triaged emergency response platform", lifespan=lifespan)

# CORS middleware for Next.js frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # For dev, restrict in prod
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class EmergencyRequest(BaseModel):
    description: str
    latitude: float
    longitude: float
    # Optional image data can be added here in base64 if needed, 
    # but we will do vision on the client side per instructions.

# Active WebSocket connections for the live dashboard
active_connections = []

def haversine(lat1, lon1, lat2, lon2):
    """Calculate the great circle distance in km between two points on the earth."""
    R = 6371  # Radius of the earth in km
    dLat = math.radians(lat2 - lat1)
    dLon = math.radians(lon2 - lon1)
    a = math.sin(dLat/2) * math.sin(dLat/2) + \
        math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * \
        math.sin(dLon/2) * math.sin(dLon/2)
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1-a))
    return R * c

def rank_services(services, lat, lon, triage_result, search_term=""):
    """
    Custom ranking algorithm based on distance, simulated load, and category match.
    In a real scenario, this would use Mapbox Directions API for traffic-adjusted ETA.
    """
    ranked = []
    category = triage_result["category"]
    
    # Priority mapping for emergencies
    priority_map = {
        "cardiac": ["hospital", "clinic"],
        "trauma": ["hospital"],
        "fire": ["fire_station", "hospital"],
        "crime": ["police"],
        "other": ["hospital", "clinic", "police", "pharmacy"]
    }
    
    preferred_types = priority_map.get(category, ["hospital"])
    
    import re
    # Extract words to match against names/types
    search_words = [w for w in re.split(r'\W+', search_term.lower()) if len(w) > 2]
    
    for s in services:
        # Distance score (lower is better, using straight line for demo)
        dist_km = haversine(lat, lon, s["latitude"], s["longitude"])
        
        # Load score (higher is worse)
        # Mock load if not in cache (using a deterministic hash of the ID for consistency)
        mock_load = (hash(s["id"]) % 100) if s["id"] not in facilities_cache else facilities_cache[s["id"]]["load_percentage"]
        
        # Category match (boolean bonus)
        is_preferred = s["type"] in preferred_types
        
        # Exact/Partial match bonus if user specifically searched for this
        name_lower = s["name"].lower()
        type_lower = s["type"].lower()
        
        match_bonus = 0
        if search_words:
            for word in search_words:
                if word in name_lower or word in type_lower:
                    match_bonus = 80 # Big bonus if the place explicitly matches the user's search
                    break
        
        # Composite score calculation (lower is better)
        # Distance (km) * 10 + Load (%) / 2 - Preferred Type Bonus - Search Match Bonus
        score = (dist_km * 10) + (mock_load * 0.5) - (50 if is_preferred else 0) - match_bonus
        
        s["distance_km"] = round(dist_km, 2)
        s["simulated_load"] = mock_load
        s["score"] = round(score, 2)
        ranked.append(s)
        
    # Sort by score ascending (lowest score = highest rank)
    ranked.sort(key=lambda x: x["score"])
    return ranked[:30] # Return top 30 to show more on map

@app.get("/")
async def root():
    return {"message": "RapidAid API is running"}

@app.get("/health")
async def health_check():
    return {"status": "healthy"}

@app.post("/triage")
async def triage_emergency(req: EmergencyRequest):
    # 1. NLP Classification
    triage_result = triage_engine.predict(req.description)
    category = triage_result.get("category", "other")
    
    # Get preferred types based on category (used for ranking bonuses only)
    priority_map = {
        "cardiac": ["hospital", "clinic"],
        "trauma": ["hospital"],
        "fire": ["fire_station", "hospital"],
        "crime": ["police"],
        "other": ["hospital", "clinic", "police", "pharmacy"]
    }
    preferred_types = priority_map.get(category, ["hospital"])
    
    # 2. Fetch ALL nearby services (hospitals, police, fire, pharmacy, clinic, etc.)
    # We always fetch everything — preferred_types only affects ranking score bonuses
    all_types = ["hospital", "clinic", "police", "fire_station", "pharmacy"]
    raw_services = await fetch_nearby_services(req.latitude, req.longitude, req.description, preferred_types=all_types)
    
    # 3. Rank Services
    ranked_services = rank_services(raw_services, req.latitude, req.longitude, triage_result, req.description)
    
    top_recommendation = ranked_services[0] if ranked_services else None

    # 4. Save to Database
    try:
        async with AsyncSessionLocal() as session:
            new_event = EmergencyEvent(
                description=req.description,
                latitude=req.latitude,
                longitude=req.longitude,
                predicted_category=triage_result["category"],
                severity_score=triage_result["severity"],
                confidence=triage_result["confidence"],
                dispatched_facility_id=top_recommendation["id"] if top_recommendation else None,
                raw_analysis=triage_result
            )
            session.add(new_event)
            await session.commit()
    except Exception as e:
        print(f"Warning: Could not save event to DB: {e}")

    # 5. Notify Dashboard via WebSockets
    dashboard_event = {
        "type": "new_emergency",
        "data": {
            "request": req.model_dump(),
            "triage": triage_result,
            "top_recommendation": top_recommendation
        }
    }
    
    # Broadcast to all connected clients
    for connection in active_connections:
        try:
            await connection.send_json(dashboard_event)
        except Exception:
            pass # Handle disconnected clients gracefully
            
    return {
        "status": "success",
        "triage_result": triage_result,
        "recommendations": ranked_services
    }

@app.websocket("/ws/dashboard")
async def websocket_dashboard(websocket: WebSocket):
    await websocket.accept()
    active_connections.append(websocket)
    try:
        while True:
            # Dashboard just listens for now
            data = await websocket.receive_text()
    except WebSocketDisconnect:
        active_connections.remove(websocket)
