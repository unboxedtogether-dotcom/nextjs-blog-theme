import { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';

// Leaflet with OpenStreetMap tiles (free, attribution required). Loaded only
// when the map view is shown. The list view carries the same information for
// keyboard and screen-reader users.
export default function SupplierMap({ suppliers, origin, radius, onSelect }) {
  const node = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);

  useEffect(() => {
    let cancelled = false;
    import('leaflet').then(({ default: L }) => {
      if (cancelled || !node.current) return;
      if (!map.current) {
        map.current = L.map(node.current, { scrollWheelZoom: false }).setView([54.3, -2.5], 5);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 18,
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        }).addTo(map.current);
        layer.current = L.layerGroup().addTo(map.current);
      }
      layer.current.clearLayers();
      const points = [];
      if (origin) {
        L.circle([origin.lat, origin.lng], { radius: radius * 1609.34, color: '#1843f4', weight: 1, fillOpacity: 0.04 }).addTo(layer.current);
        L.circleMarker([origin.lat, origin.lng], { radius: 6, color: '#14182b', fillColor: '#14182b', fillOpacity: 1 }).addTo(layer.current).bindTooltip('Search location');
        points.push([origin.lat, origin.lng]);
      }
      for (const supplier of suppliers) {
        const marker = L.circleMarker([supplier.latitude, supplier.longitude], { radius: 9, color: '#ffffff', weight: 2, fillColor: '#1843f4', fillOpacity: 1 });
        const box = document.createElement('div');
        box.className = 'bc-map-popup';
        const title = document.createElement('strong');
        title.textContent = supplier.businessName;
        const meta = document.createElement('span');
        meta.textContent = [supplier.categoryLabels.slice(0, 2).join(', '), supplier.town].filter(Boolean).join(' · ');
        const link = document.createElement('a');
        link.href = `/local-food-network/${supplier.slug}`;
        link.textContent = 'View profile →';
        box.append(title, meta, link);
        marker.bindPopup(box);
        marker.on('click', () => onSelect?.(supplier.slug));
        marker.addTo(layer.current);
        points.push([supplier.latitude, supplier.longitude]);
      }
      if (points.length > 1) map.current.fitBounds(points, { padding: [30, 30], maxZoom: 12 });
      else if (points.length === 1) map.current.setView(points[0], 11);
    });
    return () => { cancelled = true; };
  }, [suppliers, origin, radius, onSelect]);

  useEffect(() => () => { map.current?.remove(); map.current = null; }, []);

  return <div ref={node} className="bc-map" role="region" aria-label="Map of approved local food suppliers. The list view shows the same results." />;
}
