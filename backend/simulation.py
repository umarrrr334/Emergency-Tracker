import asyncio
import random
import logging
from datetime import datetime
from database import AsyncSessionLocal
from models import FacilityLoad
from sqlalchemy.future import select

logger = logging.getLogger(__name__)

# Fallback cache if DB is not available
facilities_cache = {}

async def generate_simulated_load():
    """
    Background task to generate realistic simulated load for facilities.
    Runs periodically. Writes to Postgres.
    """
    logger.info("Starting simulated load generator (Postgres)...")
    while True:
        try:
            # We'll use a new DB session per cycle
            async with AsyncSessionLocal() as session:
                for i in range(50):
                    facility_id = f"fac_{i}"
                    
                    base_load = random.poisson(3) if hasattr(random, 'poisson') else random.randint(1, 10)
                    hour = datetime.now().hour
                    time_multiplier = 1.5 if (8 <= hour <= 11) or (17 <= hour <= 20) else 1.0
                    
                    current_load = min(100, int((base_load * 10) * time_multiplier))
                    available_units = max(0, 10 - int(current_load / 10))
                    
                    # Also write to local cache for fast sync lookups in demo
                    facilities_cache[facility_id] = {
                        "load_percentage": current_load,
                        "available_units": available_units,
                        "last_updated": datetime.now().isoformat()
                    }

                    # Write to Postgres
                    try:
                        result = await session.execute(select(FacilityLoad).filter_by(id=facility_id))
                        db_facility = result.scalars().first()
                        
                        if db_facility:
                            db_facility.load_percentage = current_load
                            db_facility.available_units = available_units
                        else:
                            db_facility = FacilityLoad(
                                id=facility_id,
                                name=f"Simulated Facility {i}",
                                facility_type="hospital" if i % 2 == 0 else "police",
                                load_percentage=current_load,
                                available_units=available_units,
                                latitude=37.7749 + (random.random() - 0.5) * 0.1,
                                longitude=-122.4194 + (random.random() - 0.5) * 0.1,
                                is_simulated=True
                            )
                            session.add(db_facility)
                    except Exception as db_err:
                        # Silently fail DB operations if Postgres isn't running locally to prevent crash loop in demo
                        pass
                
                try:
                    await session.commit()
                except:
                    pass

            # Wait for 30 seconds before next update
            await asyncio.sleep(30)
        except Exception as e:
            logger.error(f"Error in simulated load generator: {e}")
            await asyncio.sleep(5)
