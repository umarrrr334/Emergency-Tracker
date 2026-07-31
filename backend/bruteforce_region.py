import asyncio
from sqlalchemy.ext.asyncio import create_async_engine

regions = [
    "eu-central-1", "eu-west-1", "eu-west-2", "eu-west-3", 
    "us-east-1", "us-east-2", "us-west-1", "us-west-2",
    "ap-south-1", "ap-southeast-1", "ap-southeast-2", "ap-northeast-1", "ap-northeast-2",
    "sa-east-1", "ca-central-1"
]

async def test_region(region):
    url = f"postgresql+asyncpg://postgres.lkbggedpgbbhvyogdytf:YVjw9MM77Fr.N%21r@aws-0-{region}.pooler.supabase.com:6543/postgres"
    engine = create_async_engine(url, connect_args={"timeout": 3})
    try:
        async with engine.begin() as conn:
            print(f"✅ SUCCESS: {region}")
            return region
    except Exception as e:
        err = str(e)[:100]
        if "tenant" not in err.lower() and "enotfound" not in err.lower():
            print(f"❌ Failed {region}: {err}")
    finally:
        await engine.dispose()
    return None

async def main():
    print("Testing regions...")
    tasks = [test_region(r) for r in regions]
    results = await asyncio.gather(*tasks)
    for r in results:
        if r:
            with open(".env", "w") as f:
                f.write(f'DATABASE_URL="postgresql+asyncpg://postgres.lkbggedpgbbhvyogdytf:YVjw9MM77Fr.N%21r@aws-0-{r}.pooler.supabase.com:6543/postgres"\n')
            print(f"Updated .env with region: {r}")
            return

if __name__ == "__main__":
    asyncio.run(main())
