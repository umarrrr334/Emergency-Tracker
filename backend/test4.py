import requests

query = """[out:json][timeout:25];
(
  node["amenity"="pharmacy"](around:5000,37.7749,-122.4194);
);
out center;"""

headers = {"User-Agent": "RapidAid/1.0"}
url = 'https://lz4.overpass-api.de/api/interpreter'
r = requests.post(url, data={'data': query}, headers=headers)
print("LZ4 Status:", r.status_code)
if r.status_code == 200:
    print("LZ4 Elements:", len(r.json().get('elements', [])))
else:
    print(r.text)
