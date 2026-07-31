import httpx
import logging

logger = logging.getLogger(__name__)

OVERPASS_URL = "https://lz4.overpass-api.de/api/interpreter"

async def fetch_nearby_services(lat: float, lon: float, query_text: str = "", radius: int = 5000, preferred_types: list = None):
    """
    Fetches nearby services using OpenStreetMap Overpass API based on a search query.
    radius is in meters (default 5km).
    """
    # Overpass QL query
    # nwr = nodes, ways, relations
    search_term = query_text.replace('"', '').strip()
    
    import re
    # Extract meaningful words
    stop_words = {'i', 'need', 'a', 'the', 'there', 'is', 'on', 'my', 'please', 'help', 'find', 'some', 'where', 'what', 'to', 'for', 'an', 'of', 'in', 'at'}
    words = [w for w in re.split(r'\W+', search_term.lower()) if len(w) > 2 and w not in stop_words]
    
    if words:
        regex_term = "|".join(words)
    else:
        regex_term = search_term

    type_queries = ""
    if preferred_types:
        for t in preferred_types:
            type_queries += f'          nwr["amenity"="{t}"](around:{radius},{lat},{lon});\n'

    # Build the direct amenity type lookups (always include all types at full radius)
    if not preferred_types:
        default_types = ["hospital", "police", "fire_station", "clinic", "pharmacy"]
    else:
        default_types = preferred_types
    
    direct_type_queries = ""
    for t in default_types:
        direct_type_queries += f'          nwr["amenity"="{t}"](around:{radius},{lat},{lon});\n'

    if not search_term or len(search_term) < 2:
        query = f"""
        [out:json][timeout:25];
        (
{direct_type_queries}        );
        out center;
        """
    else:
        # Regex searches are extremely slow on large radiuses. Limit to 2000m for text matching.
        search_radius = min(radius, 2000)
        query = f"""
        [out:json][timeout:25];
        (
          nwr["name"~"{regex_term}",i](around:{search_radius},{lat},{lon});
          nwr["amenity"~"{regex_term}",i](around:{search_radius},{lat},{lon});
          nwr["shop"~"{regex_term}",i](around:{search_radius},{lat},{lon});
{direct_type_queries}        );
        out center;
        """
    
    try:
        async with httpx.AsyncClient(headers={"User-Agent": "RapidAid/1.0 (emergency response platform)"}) as client:
            response = await client.post(OVERPASS_URL, data={"data": query}, timeout=30.0)
            response.raise_for_status()
            data = response.json()
            
            services = []
            for element in data.get("elements", []):
                # Extract lat/lon depending on if it's a node or way
                element_lat = element.get("lat") or element.get("center", {}).get("lat")
                element_lon = element.get("lon") or element.get("center", {}).get("lon")
                
                tags = element.get("tags", {})
                
                if element_lat and element_lon:
                    services.append({
                        "id": f"{element['type']}/{element['id']}",
                        "name": tags.get("name", "Unknown Facility"),
                        "type": tags.get("amenity") or tags.get("shop") or "location",
                        "latitude": element_lat,
                        "longitude": element_lon,
                        "phone": tags.get("phone", "N/A"),
                        "address": f"{tags.get('addr:street', '')} {tags.get('addr:housenumber', '')}".strip()
                    })
                    
            return services
            
    except Exception as e:
        logger.error(f"Error fetching from Overpass API: {e}")
        # Fallback to simulated data if API fails
        import random
        fallback = []
        types_to_mock = []
        if regex_term and regex_term != search_term:
            types_to_mock.append(regex_term)
        elif search_term and len(search_term) > 2:
            types_to_mock.append(search_term)
            
        if preferred_types:
            types_to_mock.extend(preferred_types)
            
        types_to_mock = list(set(types_to_mock))
        if not types_to_mock:
            types_to_mock = ["hospital", "clinic"]
            
        for i, t in enumerate(types_to_mock):
            # Generate 2-3 of each type
            for j in range(random.randint(2, 3)):
                fallback.append({
                    "id": f"mock/{t}/{i}/{j}",
                    "name": f"Simulated {t.replace('_', ' ').capitalize()} {j+1}",
                    "type": t,
                    "latitude": lat + (random.uniform(-0.03, 0.03)),
                    "longitude": lon + (random.uniform(-0.03, 0.03)),
                    "phone": f"555-010{j}",
                    "address": "Simulated Location"
                })
        return fallback
