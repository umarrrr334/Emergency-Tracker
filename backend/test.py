import asyncio
import httpx

query = """[out:json][timeout:25];
(
  nwr["amenity"="pharmacy"](around:5000,37.7749,-122.4194);
);
out center;"""

async def main():
    async with httpx.AsyncClient() as client:
        r = await client.post('https://overpass-api.de/api/interpreter', data={'data': query})
        print(r.status_code)
        if r.status_code == 200:
            print(len(r.json().get('elements', [])))
        else:
            print(r.text)

asyncio.run(main())
