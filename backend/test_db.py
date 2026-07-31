import asyncio
from database import engine

async def test():
    try:
        async with engine.begin() as conn:
            print("Connection successful!")
    except Exception as e:
        print(f"Connection failed: {e}")

if __name__ == "__main__":
    asyncio.run(test())
