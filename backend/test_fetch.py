import httpx
import asyncio

async def main():
    query = """
    [out:json][timeout:25];
    (
      node["amenity"~"pharmacy",i](around:2000,37.7749,-122.4194);
    );
    out center;
    """
    async with httpx.AsyncClient() as client:
        try:
            r = await client.post('https://overpass-api.de/api/interpreter', data={'data': query}, headers={"User-Agent": "RapidAid/1.0"})
            print("Main API Status:", r.status_code)
            if r.status_code == 200:
                print("Elements:", len(r.json().get("elements", [])))
            else:
                print("Response:", r.text[:200])
        except Exception as e:
            print("Main API Exception:", type(e), e)

asyncio.run(main())
