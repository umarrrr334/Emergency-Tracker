import asyncio
import httpx

OVERPASS_URL = "https://overpass-api.de/api/interpreter"

async def test():
    query = """
        [out:json][timeout:25];
        (
          nwr["name"~"hospital",i](around:5000,28.6139,77.209);
          nwr["amenity"~"hospital",i](around:5000,28.6139,77.209);
          nwr["shop"~"hospital",i](around:5000,28.6139,77.209);
          nwr["leisure"~"hospital",i](around:5000,28.6139,77.209);
          nwr["tourism"~"hospital",i](around:5000,28.6139,77.209);
          nwr["amenity"="hospital"](around:5000,28.6139,77.209);
        );
        out center;
    """
    try:
        headers = {
            "User-Agent": "RapidAid/1.0 (emergency response platform)",
            "Accept": "*/*"
        }
        async with httpx.AsyncClient(headers=headers) as client:
            res = await client.post(OVERPASS_URL, data={"data": query}, timeout=30.0)
            if res.status_code != 200:
                print(f"Error {res.status_code}: {res.text}")
            else:
                data = res.json()
                print(f"Success, found {len(data.get('elements', []))} elements")
    except Exception as e:
        print(f"Exception: {e}")

asyncio.run(test())
