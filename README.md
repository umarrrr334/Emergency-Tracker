# RapidAid

RapidAid is a multimodal, AI-triaged emergency response platform. It allows users in an emergency to describe their situation via text, voice, or photo. The system classifies severity and emergency type, ranking and displaying nearby relevant services (hospitals, ambulances, police, fire, pharmacies) on a live map with contact numbers. Ranking is based on a custom ETA + confidence + simulated-load scoring algorithm.

## Architecture
- **Frontend**: Next.js 15 (App Router), React, Tailwind CSS, Mapbox (Offline-first PWA).
- **Backend**: FastAPI, PostgreSQL + PostGIS (Neon/Supabase).
- **Triage NLP**: Fine-tuned DistilBERT (cost-sensitive loss).
- **Voice/Vision**: Client-side Whisper-tiny (transformers.js) and TensorFlow.js (for photos).
- **Scheduled Jobs / Simulation**: Render cron or Supabase Edge Functions for simulated service load.
- **Geo Data**: OpenStreetMap Overpass API.

## Triage Model & Cost-Sensitive Loss
The triage system utilizes a fine-tuned DistilBERT model. Given the nature of emergency responses, misclassifying a high-severity emergency as a low-severity one carries a catastrophic cost. To mitigate this, we employ a **cost-sensitive loss function** (weighted cross-entropy/focal loss). The training logs output a confusion-cost matrix rather than just generic accuracy, ensuring our model prioritizes correctly triaging critical emergencies.

## Simulated vs Real Data
> **IMPORTANT NOTE**: The facility "loads" (busyness of a hospital, ambulance availability, etc.) and real-time active request streams in the dashboard are **SIMULATED**. They are generated via a Poisson-process model running via a scheduled job for demonstration purposes. Only the geolocation of the services (via Overpass API) is real.

## Setup Instructions

### Prerequisites
- Node.js (v18+)
- Python (v3.10+)
- PostgreSQL (with PostGIS extension)

### Frontend (Next.js)
1. `cd frontend`
2. `npm install`
3. Set up `.env.local` (Mapbox token)
4. `npm run dev`

### Backend (FastAPI)
1. `cd backend`
2. `python -m venv venv`
3. `.\venv\Scripts\activate` (Windows) or `source venv/bin/activate` (Mac/Linux)
4. `pip install -r requirements.txt`
5. `uvicorn main:app --reload`
