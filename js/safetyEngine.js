const GRID_SIZE_LAT = 0.0018;
const GRID_SIZE_LNG = 0.0024;

let gridLayer = null;
let lastHour = new Date().getHours();
let isEmergencyMode = false;

export function setSafetyEngineEmergencyMode(isActive) {
    isEmergencyMode = isActive;
    if (gridLayer) {
        if (isActive) {
            gridLayer.clearLayers();
        } else {
            // Need to manually call updateGrid, but it's scoped inside initSafetyEngine.
            // We can just trigger a map moveend event or zoomend to redraw.
        }
    }
}

export function initSafetyEngine(map) {
    // Create a custom pane so the grid is natively below markers and polylines
    if (!map.getPane('safetyGrid')) {
        map.createPane('safetyGrid');
        map.getPane('safetyGrid').style.zIndex = 390; // Between tilePane (200) and overlayPane (400)
    }

    if (gridLayer) {
        map.removeLayer(gridLayer);
    }
    gridLayer = L.layerGroup().addTo(map);

    function updateGrid() {
        if (isEmergencyMode) {
            gridLayer.clearLayers();
            return;
        }

        const zoom = map.getZoom();
        if (zoom < 14) {
            gridLayer.clearLayers();
            return;
        }

        const bounds = map.getBounds();
        const north = bounds.getNorth();
        const south = bounds.getSouth();
        const east = bounds.getEast();
        const west = bounds.getWest();

        if (north - south > 0.5 || east - west > 0.5) {
            gridLayer.clearLayers();
            return;
        }

        gridLayer.clearLayers();

        const startLat = Math.floor(south / GRID_SIZE_LAT) * GRID_SIZE_LAT;
        const endLat = Math.ceil(north / GRID_SIZE_LAT) * GRID_SIZE_LAT;
        const startLng = Math.floor(west / GRID_SIZE_LNG) * GRID_SIZE_LNG;
        const endLng = Math.ceil(east / GRID_SIZE_LNG) * GRID_SIZE_LNG;

        for (let lat = startLat; lat < endLat; lat += GRID_SIZE_LAT) {
            for (let lng = startLng; lng < endLng; lng += GRID_SIZE_LNG) {
                drawGridCell(lat, lng, map);
            }
        }
    }

    map.on('moveend', updateGrid);
    map.on('zoomend', updateGrid);

    updateGrid();

    // Check every minute if hour changed (to trigger night mode)
    setInterval(() => {
        const currentHour = new Date().getHours();
        if (currentHour !== lastHour) {
            lastHour = currentHour;
            updateGrid();
        }
    }, 60000);
}

function seededRandom(lat, lng, seed) {
    const x = Math.sin(lat * 12.9898 + lng * 78.233 + seed) * 43758.5453;
    return x - Math.floor(x);
}

function getPrimaryRisk(crime, lighting, crowd, police, isNight) {
    const scores = [
        { name: "Historical Crime Reports", score: crime },
        { name: "Poor Street Lighting", score: lighting },
        { name: "Isolated Area (Low Crowd)", score: crowd },
        { name: "Far from Police Presence", score: police }
    ];

    scores.sort((a, b) => b.score - a.score); // highest risk first
    const topRisk = scores[0];

    if (isNight && topRisk.score < 50) {
        return "Night-Time Risk Area";
    }
    return topRisk.name;
}

export function calculateRiskForCoordinate(lat, lng) {
    const roundedLat = parseFloat(lat.toFixed(5));
    const roundedLng = parseFloat(lng.toFixed(5));

    // Base risks (0 is safe, 100 is max danger)
    const crimeScore = Math.floor(seededRandom(roundedLat, roundedLng, 1) * 100);
    const lightingScore = Math.floor(seededRandom(roundedLat, roundedLng, 2) * 100);
    const crowdScore = Math.floor(seededRandom(roundedLat, roundedLng, 3) * 100);
    const policeDistanceScore = Math.floor(seededRandom(roundedLat, roundedLng, 4) * 100);

    const hour = new Date().getHours();
    const isNight = hour >= 19 || hour < 6 || document.body.classList.contains('force-night');
    const timePenalty = isNight ? 15 : 0;

    let riskScore =
        0.30 * crimeScore +
        0.20 * lightingScore +
        0.20 * crowdScore +
        0.15 * policeDistanceScore;

    riskScore = Math.floor(riskScore) + timePenalty;
    if (riskScore > 100) riskScore = 100;

    let color, riskLevel;
    // 0-40 = Green, 41-70 = Orange, 71-100 = Red
    if (riskScore > 70) {
        color = '#ef4444'; // Red
        riskLevel = 'High Risk';
    } else if (riskScore > 40) {
        color = '#f97316'; // Orange
        riskLevel = 'Medium Risk';
    } else {
        color = '#22c55e'; // Green
        riskLevel = 'Low Risk';
    }

    const primaryRisk = getPrimaryRisk(crimeScore, lightingScore, crowdScore, policeDistanceScore, isNight);

    return {
        riskScore, // 0 to 100 (danger)
        safetyScore: 100 - riskScore, // 100 to 0 (safety)
        color,
        riskLevel,
        isNight,
        primaryRisk,
        raw: { crimeScore, lightingScore, crowdScore, policeDistanceScore, timePenalty }
    };
}

export function isRedZone(lat, lng) {
    const { riskLevel } = calculateRiskForCoordinate(lat, lng);
    return riskLevel === 'High Risk';
}

function drawGridCell(lat, lng, map) {
    const data = calculateRiskForCoordinate(lat, lng);

    const bounds = [
        [lat, lng],
        [lat + GRID_SIZE_LAT, lng + GRID_SIZE_LNG]
    ];

    const rect = L.rectangle(bounds, {
        color: data.color,
        weight: 1,
        fillColor: data.color,
        fillOpacity: 0.45,
        stroke: true,
        opacity: 0.2,
        pane: 'safetyGrid'
    });

    const popupContent = `
        <div style="font-family: 'Inter', sans-serif; min-width: 220px; padding: 5px;">
            <div style="border-bottom: 2px solid ${data.color}; padding-bottom: 8px; margin-bottom: 10px; text-align: center;">
                <h4 style="margin: 0 0 4px 0; color: ${data.color}; font-size: 14px; text-transform: uppercase; letter-spacing: 1px;">${data.riskLevel}</h4>
                <p style="margin: 0; font-weight: 800; font-size: 32px; color: #1e293b;">${data.safetyScore}% <span style="font-size: 14px; color: #64748b; font-weight: 500;">Safe</span></p>
            </div>
            
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 12px; color: #475569; margin-bottom: 12px;">
                <div style="background: #f8fafc; padding: 6px; border-radius: 4px;">
                    <strong style="display: block; color: #334155;">Crime</strong>
                    <span style="${data.raw.crimeScore > 70 ? 'color: #ef4444; font-weight: bold;' : ''}">${data.raw.crimeScore}/100</span>
                </div>
                <div style="background: #f8fafc; padding: 6px; border-radius: 4px;">
                    <strong style="display: block; color: #334155;">Lighting</strong>
                    <span style="${data.raw.lightingScore > 70 ? 'color: #ef4444; font-weight: bold;' : ''}">${data.raw.lightingScore}/100</span>
                </div>
            </div>
            
            <div style="background: ${data.isNight ? '#fee2e2' : '#f1f5f9'}; padding: 8px; border-radius: 4px; font-size: 12px; margin-bottom: 8px;">
                <strong style="color: #334155;">Time Impact:</strong> 
                <span style="color: ${data.isNight ? '#ef4444' : '#10b981'}; font-weight: 600;">
                    ${data.isNight ? '+15 Risk Penalty (Night)' : 'Normal Daytime'}
                </span>
            </div>

            <div style="font-size: 12px; padding: 8px; border-left: 3px solid #ef4444; background: #fff5f5;">
                <strong style="color: #991b1b;">Primary Risk:</strong><br>
                <span style="color: #ef4444; font-style: italic;">${data.primaryRisk}</span>
            </div>
        </div>
    `;

    rect.bindPopup(popupContent, { maxWidth: 300 });

    gridLayer.addLayer(rect);
}
