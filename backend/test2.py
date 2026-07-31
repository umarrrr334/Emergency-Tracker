import requests

query = """[out:json][timeout:25];
(
  nwr["amenity"="pharmacy"](around:5000,37.7749,-122.4194);
);
out center;"""

headers = {"User-Agent": "RapidAid/1.0 (emergency response platform)"}
r = requests.post('https://overpass-api.de/api/interpreter', data=query.encode('utf-8'), headers=headers)
print(r.status_code)
if r.status_code == 200:
    print(len(r.json().get('elements', [])))
else:
    print(r.text)
