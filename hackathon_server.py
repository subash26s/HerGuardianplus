import http.server
import socketserver
import json
import os
import time

PORT = 8000
SIGNAL_FILE = "hardware_sos.json"

emergency_state = {
    "active": False,
    "timestamp": None,
    "lat": None,
    "lng": None,
    "location_history": [] # Stores [{lat, lng}, ...]
}

class HerGuardianHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        super().end_headers()

    def do_POST(self):
        global emergency_state
        path_clean = self.path.split('?')[0]
        
        if path_clean == '/api/emergency-trigger':
            content_length = int(self.headers.get('Content-Length', 0))
            post_data = self.rfile.read(content_length) if content_length > 0 else b'{}'
            try:
                data = json.loads(post_data.decode('utf-8'))
            except:
                data = {}
            
            emergency_state['active'] = True
            emergency_state['timestamp'] = int(time.time() * 1000)
            emergency_state['lat'] = data.get('lat')
            emergency_state['lng'] = data.get('lng')
            emergency_state['location_history'] = [{"lat": emergency_state['lat'], "lng": emergency_state['lng']}] if emergency_state['lat'] else []
            
            print(f"🔥 EMERGENCY TRIGGERED: {emergency_state}")
            
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({"status": "success", "state": emergency_state}).encode('utf-8'))

        elif path_clean == '/api/emergency-resolve':
            emergency_state['active'] = False
            emergency_state['timestamp'] = int(time.time() * 1000)
            print(f"✅ EMERGENCY RESOLVED")
            
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({"status": "success", "state": emergency_state}).encode('utf-8'))

        elif path_clean == '/api/emergency-update':
            content_length = int(self.headers.get('Content-Length', 0))
            post_data = self.rfile.read(content_length) if content_length > 0 else b'{}'
            try:
                data = json.loads(post_data.decode('utf-8'))
                # Only update if there's an active emergency
                if emergency_state['active']:
                    emergency_state['lat'] = data.get('lat')
                    emergency_state['lng'] = data.get('lng')
                    if emergency_state['lat'] and emergency_state['lng']:
                        emergency_state['location_history'].append({"lat": data.get('lat'), "lng": data.get('lng')})
                    # We don't necessarily update 'timestamp' here to avoid re-triggering 'New Emergency' logic,
                    # unless we want to force UI updates. Polling will pick up new lat/lng.
                    # print(f"📍 LOCATION UPDATE: {emergency_state['lat']}, {emergency_state['lng']}")
            except:
                pass
            
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({"status": "success", "state": emergency_state}).encode('utf-8'))

        elif path_clean == '/alert':
            # Hardware Trigger legacy redirect to new api
            content_length = int(self.headers.get('Content-Length', 0))
            post_data = self.rfile.read(content_length)
            
            try:
                data = json.loads(post_data.decode('utf-8'))
                print(f"\nALERT: HARDWARE SOS RECEIVED FROM ESP32!")
                emergency_state['active'] = True
                emergency_state['timestamp'] = int(time.time() * 1000)
                emergency_state['lat'] = data.get('lat') or data.get('lon') 
                emergency_state['lng'] = data.get('lon') or data.get('lng')
            except Exception as e:
                print(f"Error processing POST: {str(e)}")
            
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps({"status": "success", "message": "Alert propagated"}).encode('utf-8'))
        else:
            self.send_response(404)
            self.end_headers()

    def do_GET(self):
        global emergency_state
        path_clean = self.path.split('?')[0]
        
        if path_clean == '/api/emergency-status':
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(emergency_state).encode('utf-8'))
            return
            
        elif path_clean == '/hardware_sos.json':
            self.send_response(200)
            self.send_header('Content-type', 'application/json')
            self.end_headers()
            if emergency_state['active']:
                legacy = {
                    "timestamp": emergency_state['timestamp'],
                    "lat": emergency_state['lat'],
                    "lon": emergency_state['lng']
                }
                self.wfile.write(json.dumps(legacy).encode('utf-8'))
            else:
                self.wfile.write(b"{}")
            return
        
        # Default behavior for other files
        return http.server.SimpleHTTPRequestHandler.do_GET(self)
        
        # Default behavior for other files
        return http.server.SimpleHTTPRequestHandler.do_GET(self)

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'POST, GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

# Run the server
with socketserver.TCPServer(("", PORT), HerGuardianHandler) as httpd:
    print(f"HerGuardian+ Backend Shield Active on Port {PORT}")
    print(f"Waiting for ESP32 triggers at /alert...")
    httpd.serve_forever()
