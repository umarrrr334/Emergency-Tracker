import httpx
import asyncio

async def test_overpass():
    query1 = '''[out:json];(nwr["name"~"(?i)hospital"](around:500,12.9,77.5););out center;'''
    query2 = '''[out:json];(nwr["name"~"hospital",i](around:500,12.9,77.5););out center;'''
    
    headers = {"User-Agent": "RapidAid/1.0 (emergency response platform)"}
    async with httpx.AsyncClient(headers=headers) as client:
        r1 = await client.post('https://overpass-api.de/api/interpreter', data={'data': query1})
        print(f"Query 1: {r1.status_code}")
        if r1.status_code != 200:
            print(r1.text)
        else:
            print(r1.json().get('elements', [])[:1])
        
        r2 = await client.post('https://overpass-api.de/api/interpreter', data={'data': query2})
        print(f"Query 2: {r2.status_code}")
        if r2.status_code != 200:
            print(r2.text)
        else:
            print(r2.json().get('elements', [])[:1])

asyncio.run(test_overpass())
