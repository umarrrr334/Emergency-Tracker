import httpx
import asyncio

async def test():
    url = "https://lkbggedpgbbhvyogdytf.supabase.co/rest/v1/emergency_events?select=*"
    headers = {
        "apikey": "YOUR_SUPABASE_PUBLISHABLE_KEY",
        "Authorization": "Bearer YOUR_SUPABASE_SECRET_KEY"
    }
    async with httpx.AsyncClient() as client:
        response = await client.get(url, headers=headers)
        print("Status:", response.status_code)
        print("Response:", response.text)

asyncio.run(test())
