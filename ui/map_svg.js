/**
 * ui/map_svg.js
 * 策略遊戲式純 SVG 領土地圖繪製器（D-029；道路／節點／軍隊／行軍圖層已拆至 map_svg_layers.js，單檔 ≤ 340 行）。
 */
(function (Game) {
  'use strict';

  function escXml(str) {
    return Game.UI.MapSvgLayers.escXml(str);
  }

  function hexToRgb(hex) {
    var s = String(hex || '#888888').replace('#', '');
    if (s.length !== 6) { return { r: 136, g: 136, b: 136 }; }
    return {
      r: parseInt(s.slice(0, 2), 16) || 0,
      g: parseInt(s.slice(2, 4), 16) || 0,
      b: parseInt(s.slice(4, 6), 16) || 0
    };
  }

  function tintTerritoryColor(hex, alphaOverride) {
    var rgb = hexToRgb(hex);
    var paper = { r: 243, g: 235, b: 215 };
    var alpha = typeof alphaOverride === 'number' ? alphaOverride : 0.42;
    var r = Math.round(rgb.r * alpha + paper.r * (1 - alpha));
    var g = Math.round(rgb.g * alpha + paper.g * (1 - alpha));
    var b = Math.round(rgb.b * alpha + paper.b * (1 - alpha));
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function polyToPath(pts) {
    if (!pts || pts.length < 2) { return ''; }
    var d = ['M' + pts[0].x.toFixed(1) + ',' + pts[0].y.toFixed(1)];
    var i;
    for (i = 1; i < pts.length; i += 1) {
      d.push('L' + pts[i].x.toFixed(1) + ',' + pts[i].y.toFixed(1));
    }
    d.push('Z');
    return d.join(' ');
  }

  function territoryPathD(tr) {
    var list = tr.loops.length > 0 ? tr.loops : tr.fallbackPolys;
    var parts = [];
    var i;
    for (i = 0; i < list.length; i += 1) {
      var seg = polyToPath(list[i]);
      if (seg) { parts.push(seg); }
    }
    return parts.join(' ');
  }

  function buildMapSvgString(mapView, options) {
    var opts = options || {};
    var selectedId = opts.selectedCountryId || null;
    var playerId = opts.playerCountryId || null;
    var scene = Game.MapGeom.buildMapScene(mapView, { seed: opts.seed });
    var Layers = Game.UI.MapSvgLayers;
    var w = scene.width;
    var h = scene.height;
    var parAttr = opts.fillHeight ? ' preserveAspectRatio="xMidYMid slice"' : '';
    var parts = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '"' + parAttr + ' role="img" aria-label="列國疆域圖">',
      '<defs>',
      '<radialGradient id="map-paper-bg" cx="50%" cy="50%" r="65%">',
      '<stop offset="0%" stop-color="#f7f0e0"/><stop offset="100%" stop-color="#e8dcc4"/>',
      '</radialGradient>',
      '<pattern id="map-minor-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">',
      '<rect width="7" height="7" fill="#e7e1d4"/>',
      '<line x1="0" y1="0" x2="0" y2="7" stroke="#a69d8e" stroke-width="1.2" stroke-opacity="0.7"/>',
      '</pattern>',
      '</defs>',
      '<rect x="0" y="0" width="' + w + '" height="' + h + '" fill="url(#map-paper-bg)"/>',
      '<rect x="5" y="5" width="' + (w - 10) + '" height="' + (h - 10) + '" fill="none" stroke="#baa98e" stroke-width="1.2"/>',
      '<rect x="9" y="9" width="' + (w - 18) + '" height="' + (h - 18) + '" fill="none" stroke="#cfc0a7" stroke-width="0.7"/>'
    ];

    parts.push('<g id="map-territories">');
    var terrPathByOwner = {};
    var i;
    for (i = 0; i < scene.territories.length; i += 1) {
      terrPathByOwner[scene.territories[i].owner] = territoryPathD(scene.territories[i]);
    }
    var plates = scene.plates || [];
    for (i = 0; i < plates.length; i += 1) {
      var pl = plates[i];
      var pD = polyToPath(pl.poly);
      var pFill = !pl.intelKnown ? pl.fillColor : (pl.isMajor ? tintTerritoryColor(pl.fillColor, 0.44) : pl.fillColor);
      parts.push(
        '<path d="' + pD + '" fill="' + pFill + '" class="map-plate-hit" style="cursor:' + (pl.intelKnown ? 'pointer' : 'default') + ';"' +
        ' data-node-id="' + escXml(pl.nodeId) + '"' +
        ' data-node-name="' + escXml(pl.nodeName) + '"' +
        ' data-owner="' + escXml(pl.owner) + '"' +
        ' data-owner-name="' + escXml(pl.ownerName) + '"' +
        ' data-is-major="' + (pl.isMajor ? '1' : '0') + '"' +
        ' data-node-type="' + escXml(pl.type) + '"' +
        ' data-intel-known="' + (pl.intelKnown ? '1' : '0') + '"/>'
      );
    }
    parts.push('</g>');

    parts.push('<g id="map-borders" fill="none" pointer-events="none">');
    for (i = 0; i < scene.intraBorders.length; i += 1) {
      var ia = scene.intraBorders[i];
      parts.push('<line x1="' + ia.a.x.toFixed(1) + '" y1="' + ia.a.y.toFixed(1) + '" x2="' + ia.b.x.toFixed(1) + '" y2="' + ia.b.y.toFixed(1) + '" stroke="#6e5f4d" stroke-width="0.85" stroke-dasharray="3,2.5" stroke-opacity="0.65"/>');
    }
    for (i = 0; i < scene.interBorders.length; i += 1) {
      var ib = scene.interBorders[i];
      var bothMinor = !ib.majorA && !ib.majorB;
      parts.push('<line x1="' + ib.a.x.toFixed(1) + '" y1="' + ib.a.y.toFixed(1) + '" x2="' + ib.b.x.toFixed(1) + '" y2="' + ib.b.y.toFixed(1) + '" stroke="' + (bothMinor ? '#6b6052' : '#261c13') + '" stroke-width="' + (bothMinor ? '1.35' : '2.45') + '" stroke-linecap="round"/>');
    }
    if (playerId && terrPathByOwner[playerId]) {
      parts.push('<path id="map-player-highlight" d="' + terrPathByOwner[playerId] + '" stroke="#9e2424" stroke-width="3.8" stroke-linejoin="round"/>');
    }
    if (selectedId && terrPathByOwner[selectedId]) {
      parts.push('<path id="map-selected-highlight" d="' + terrPathByOwner[selectedId] + '" stroke="#c58b1a" stroke-width="2.7" stroke-dasharray="7,4" stroke-linejoin="round"/>');
    }
    parts.push('</g>');

    parts.push(Layers.buildRoadMarkup(scene.roads));
    parts.push(Layers.buildNodesMarkup(mapView.nodes || []));
    parts.push(Layers.buildArmiesMarkup(mapView.knownArmies || [], mapView.scoutedEnemyArmies || [], mapView.coalitionArmies || [], mapView.massingWarnings || []));
    parts.push(Layers.buildMarchPreviewMarkup(mapView.nodes || [], opts.marchTargetNodeId || null, opts.marchRouteNodeIds || null));

    var nearOwners = {};
    var refCid = playerId || selectedId;
    if (refCid) {
      nearOwners[refCid] = true;
      var nOwnerMap = {};
      (mapView.nodes || []).forEach(function (mn) { nOwnerMap[mn.id] = mn.owner; });
      (mapView.edges || []).forEach(function (me) {
        var oa = nOwnerMap[me.from];
        var ob = nOwnerMap[me.to];
        if (oa === refCid && ob) { nearOwners[ob] = true; }
        if (ob === refCid && oa) { nearOwners[oa] = true; }
      });
    }
    parts.push(Game.UI.MapLabels.buildLabelsSvgMarkup(scene.labels, selectedId, playerId, nearOwners));
    parts.push('</svg>');

    return { svgString: parts.join(''), scene: scene };
  }

  function renderMapSvg(container, mapView, selectedCountryId, onSelectCountry, options) {
    if (!container) { return null; }
    var opts = options || {};
    var prevState = container._mapStageRef ? container._mapStageRef._mapViewState : null;
    container.innerHTML = '';
    if (!mapView) { return null; }

    var built = buildMapSvgString(mapView, {
      seed: opts.seed,
      selectedCountryId: selectedCountryId,
      playerCountryId: opts.playerCountryId || null,
      marchTargetNodeId: opts.marchTargetNodeId || null,
      marchRouteNodeIds: opts.marchRouteNodeIds || null,
      fillHeight: Boolean(opts.fillHeight)
    });

    var stage = document.createElement('div');
    stage.className = 'map-stage';
    if (prevState) { stage._mapViewState = prevState; }
    container._mapStageRef = stage;

    var host = document.createElement('div');
    host.className = 'map-svg-host';
    host.innerHTML = built.svgString;
    stage.appendChild(host);

    var tooltip = document.createElement('div');
    tooltip.className = 'map-tooltip';
    stage.appendChild(tooltip);
    container.appendChild(stage);

    var svg = host.querySelector('svg');
    if (Game.UI.MapInteract && svg) {
      Game.UI.MapInteract.attachInteractions({
        stage: stage, host: host, svg: svg, tooltip: tooltip,
        width: built.scene.width, height: built.scene.height,
        seedKey: String(opts.seed || ''), onSelectCountry: onSelectCountry,
        onSelectNode: opts.onSelectNode || null
      });
    }
    if (opts.showLegend !== false && Game.UI.MapLabels) {
      Game.UI.MapLabels.renderLegend(container);
    }
    return built;
  }

  Game.UI.buildMapSvgString = buildMapSvgString;
  Game.UI.renderMapSvg = renderMapSvg;
})(window.Game);
