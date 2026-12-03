Here's how to send and read data with the API. Replace `localhost:3000` with your server's address.

## 1. Send data (POST)

**URL:** `POST http://localhost:3000/api/ack`

**JSON (recommended)**
- Header: `Content-Type: application/json`
- Body:
```json
{
  "deviceId": "iot-1",
  "status": "ON",
  "temperature": 28.5
}
```
You can put any fields in the body. `deviceId` is optional, but include it if you want to filter by device later.

**Plain text (for simple IoT devices)**
- Header: `Content-Type: text/plain`
- Body: `ACK_OK`
- Plain text can't carry a `deviceId` field, so add it to the URL instead: `POST /api/ack?deviceId=iot-1`

**Response (201)**
```json
{
  "success": true,
  "message": "Acknowledgement received",
  "data": {
    "id": "mx72cxben8l4",
    "deviceId": "iot-1",
    "data": { "deviceId": "iot-1", "status": "ON", "temperature": 28.5 },
    "receivedAt": "2026-12-03T04:37:32.714Z"
  }
}
```

## 2. Get the latest data (GET)

| What you want | URL |
|---|---|
| Latest from any device | `GET http://localhost:3000/api/ack/latest` |
| Latest from one device | `GET http://localhost:3000/api/ack/latest?deviceId=iot-1` |

**Response (200)**
```json
{
  "success": true,
  "data": {
    "id": "mx72cxben8l4",
    "deviceId": "iot-1",
    "data": { "deviceId": "iot-1", "status": "ON", "temperature": 28.5 },
    "receivedAt": "2026-12-03T04:37:32.714Z"
  }
}
```
If nothing has been sent yet, it returns 404 with `"No acknowledgement found"`.

## 3. Get the history (GET)

| What you want | URL |
|---|---|
| Last 20 entries | `GET http://localhost:3000/api/ack` |
| Last 50 entries | `GET http://localhost:3000/api/ack?limit=50` |
| History for one device | `GET http://localhost:3000/api/ack?deviceId=iot-1&limit=10` |

The list is newest first and holds at most 100 entries.

## 4. Clear everything (optional)

`DELETE http://localhost:3000/api/ack`

## Typical flow
1. The IoT device sends `POST /api/ack` with its data.
2. Your other device calls `GET /api/ack/latest?deviceId=iot-1` every few seconds to pick up the newest data.

No token or other headers are needed, only `Content-Type` on the POST.