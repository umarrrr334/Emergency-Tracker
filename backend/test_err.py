import asyncio
import httpx

query = """[out:json][timeout:25];
(
  node["name"~"(?i)pharmacy"](around:5000,37.7749,-122.4194);
  node["amenity"~"(?i)pharmacy"](around:5000,37.7749,-122.4194);
  node["shop"~"(?i)pharmacy"](around:5000,37.7749,-122.4194);
  node["leisure"~"(?i)pharmacy"](around:5000,37.7749,-122.4194);
  node["tourism"~"(?i)pharmacy"](around:5000,37.7749,-122.4194);
);
out center;"""

async def main():
    async with httpx.AsyncClient(headers={"User-Agent": "RapidAid/1.0 (emergency response platform)"}) as client:
        r = await client.post('https://lz4.overpass-api.de/api/interpreter', data={'data': query})
        print(r.status_code)
        print(r.text)

asyncio.run(main())
