/**
 * Hand-crafted watercolor & sepia-ink caricature of the iconic "Three Cossacks"
 * monument in stanitsa Alekseevskaya (Volgograd Oblast) for the main menu banner.
 */

export function renderCossacksCaricatureSvg(width = 168): string {
  const height = Math.round(width * (124 / 240));
  return `<svg viewBox="0 0 240 124" width="${width}" height="${height}" role="img" aria-label="Акварельная карикатура казаков — достопримечательность станицы Алексеевской" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="cz-wc-wash" x="-12%" y="-12%" width="124%" height="124%">
      <feTurbulence type="fractalNoise" baseFrequency="0.055" numOctaves="3" seed="13" result="noise"/>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.4" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="cz-wc-bloom" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="3.2"/>
    </filter>
    <filter id="cz-ink" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="19" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="0.65" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <radialGradient id="cz-aura" cx="50%" cy="46%" r="52%">
      <stop offset="0%" stop-color="#bae6fd" stop-opacity="0.38"/>
      <stop offset="55%" stop-color="#fef08a" stop-opacity="0.26"/>
      <stop offset="100%" stop-color="#fef9c3" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="cz-tunic-a" x1="0.1" y1="0" x2="0.9" y2="1">
      <stop offset="0%" stop-color="#a8b478"/>
      <stop offset="48%" stop-color="#7f8d54"/>
      <stop offset="100%" stop-color="#556239"/>
    </linearGradient>
    <linearGradient id="cz-tunic-b" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#96a36b"/>
      <stop offset="55%" stop-color="#6f7c4a"/>
      <stop offset="100%" stop-color="#4d5934"/>
    </linearGradient>
    <linearGradient id="cz-cap" x1="0" y1="0" x2="0.8" y2="1">
      <stop offset="0%" stop-color="#6c8055"/>
      <stop offset="100%" stop-color="#435334"/>
    </linearGradient>
    <linearGradient id="cz-skin" x1="0.15" y1="0.05" x2="0.85" y2="0.95">
      <stop offset="0%" stop-color="#ffe7cf"/>
      <stop offset="60%" stop-color="#f3c098"/>
      <stop offset="100%" stop-color="#dd9c72"/>
    </linearGradient>
    <linearGradient id="cz-log" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#cf965c"/>
      <stop offset="48%" stop-color="#9b6536"/>
      <stop offset="100%" stop-color="#683f1f"/>
    </linearGradient>
    <linearGradient id="cz-boot" x1="0.1" y1="0" x2="0.9" y2="1">
      <stop offset="0%" stop-color="#634b3b"/>
      <stop offset="100%" stop-color="#2f2219"/>
    </linearGradient>
    <linearGradient id="cz-bottle" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#73a46b"/>
      <stop offset="55%" stop-color="#416e43"/>
      <stop offset="100%" stop-color="#254428"/>
    </linearGradient>
  </defs>

  <!-- Loose wet-on-wet watercolor blooms & soft ground shadow -->
  <g filter="url(#cz-wc-bloom)">
    <ellipse cx="120" cy="54" rx="102" ry="44" fill="url(#cz-aura)"/>
    <ellipse cx="32" cy="70" rx="19" ry="22" fill="#77b377" opacity="0.28"/>
    <ellipse cx="209" cy="68" rx="19" ry="24" fill="#77b377" opacity="0.28"/>
    <ellipse cx="120" cy="112" rx="95" ry="9" fill="#8b6f4e" opacity="0.26"/>
    <circle cx="24" cy="36" r="2.2" fill="#93c5fd" opacity="0.45"/>
    <circle cx="218" cy="32" r="2.6" fill="#fcd34d" opacity="0.45"/>
    <circle cx="195" cy="22" r="1.8" fill="#86efac" opacity="0.45"/>
  </g>

  <!-- Painterly evergreen thujas & sketchy wattle fence (pleten) -->
  <g filter="url(#cz-wc-wash)" opacity="0.86">
    <path d="M24 90 Q17 75 23 61 Q20 53 27 42 Q33 54 31 63 Q36 76 31 90 Z" fill="#528855" opacity="0.72"/>
    <path d="M27 86 Q24 68 28 48 Q31 68 29 86 Z" fill="#86ba7c" opacity="0.5"/>
    <path d="M208 90 Q203 75 208 60 Q206 50 213 39 Q220 51 217 62 Q223 76 216 90 Z" fill="#528855" opacity="0.72"/>
    <path d="M212 86 Q210 66 213 46 Q216 66 215 86 Z" fill="#86ba7c" opacity="0.5"/>
    <path d="M35 61 Q120 57 205 61 L204 84 Q120 82 36 84 Z" fill="#b4895c" opacity="0.28"/>
  </g>
  <g stroke="#7a5435" stroke-linecap="round" fill="none" opacity="0.5" filter="url(#cz-ink)">
    <path d="M36 62 Q78 59 120 61 T204 62" stroke-width="1.3"/>
    <path d="M34 68 Q78 71 120 67 T205 69" stroke-width="1.2"/>
    <path d="M37 74 Q82 72 122 75 T203 74" stroke-width="1.2"/>
    <path d="M44 56 L43 84 M86 57 L86 83 M150 56 L150 83 M196 57 L196 84" stroke-width="1.5"/>
  </g>

  <!-- === MIDDLE COSSACK (tall, lean, standing behind bench with hands on hips) === -->
  <g filter="url(#cz-wc-wash)">
    <path d="M106 94 L104 109 Q100 112 104 113 L112 113 L113 94 Z" fill="url(#cz-boot)"/>
    <path d="M119 94 L119 113 L127 113 Q131 112 127 109 L126 94 Z" fill="url(#cz-boot)"/>
    <path d="M101 46 Q114 42 127 46 Q135 53 137 61 Q136 67 127 71 L126 85 L101 85 L100 71 Q91 67 91 61 Q93 53 101 46 Z" fill="url(#cz-tunic-b)"/>
    <rect x="108.5" y="42.5" width="11" height="4.5" rx="2" fill="#637041"/>
    <circle cx="102.5" cy="31" r="2.7" fill="#ecb48b"/>
    <circle cx="125.5" cy="31" r="2.7" fill="#ecb48b"/>
    <path d="M103 27 Q103 19 114 19 Q125 19 125 27 Q125 38 119 41.5 Q114 43.5 109 41.5 Q103 38 103 27 Z" fill="url(#cz-skin)"/>
    <circle cx="108.5" cy="33.5" r="3" fill="#e57368" opacity="0.34"/>
    <circle cx="119.5" cy="33.5" r="3" fill="#e57368" opacity="0.34"/>
  </g>
  <g stroke="#4a3120" fill="none" stroke-linecap="round" stroke-linejoin="round" filter="url(#cz-ink)">
    <path d="M101 47 Q114 43 127 47 Q135 54 136.5 61 Q134 67 126 70 M101 47 Q93 54 91.5 61 Q94 67 101 70" stroke-width="1.25"/>
    <path d="M104 54 Q102 66 101 79 M124 54 Q125 66 126 79" stroke-width="1" opacity="0.62"/>
    <path d="M114 46 L114 57" stroke-width="1" opacity="0.68"/>
    <path d="M102 67 Q114 70 126 67" stroke="#5c381e" stroke-width="2.3"/>
    <rect x="111.8" y="66.2" width="4.4" height="3" rx="0.6" fill="#eab308" stroke-width="0.8"/>
    <path d="M103.5 27 Q103.5 38 109 41.5 Q114 43.3 119 41.5 Q124.5 38 124.5 27" stroke-width="1.2"/>
    <path d="M108.5 29.5 Q110.5 27.8 112.5 29.5 M115.5 29.5 Q117.5 27.8 119.5 29.5" stroke-width="1.25"/>
    <path d="M114 30.2 Q115.6 32.5 113.6 33.4" stroke-width="1"/>
    <path d="M108 36 Q111.2 33.6 114 35.4 Q116.8 33.6 120 36 Q116.8 37.2 114 36.2 Q111.2 37.2 108 36 Z" fill="#6d4628" stroke-width="0.95"/>
    <path d="M111.2 38.6 Q114 40.5 116.8 38.6" stroke-width="1"/>
  </g>
  <g transform="translate(114 21) rotate(-9)">
    <g filter="url(#cz-wc-wash)">
      <path d="M-13.5 0 Q-14 -10.5 0 -11 Q14 -10.5 13.5 0 Z" fill="url(#cz-cap)"/>
      <path d="M-9 -6.5 Q0 -9.5 9 -6.5" stroke="#fef9c3" stroke-width="1.5" opacity="0.35" fill="none" stroke-linecap="round"/>
      <rect x="-11.5" y="-2.2" width="23" height="4.2" rx="1.2" fill="#c9433b"/>
      <path d="M-11.5 2 Q0 5.6 12.5 2 Q6 6.8 -9 4.5 Z" fill="#2c241e"/>
    </g>
    <path d="M-13 0 Q-13.5 -10 0 -10.5 Q13.5 -10 13 0 M-11.2 2 Q0 5.5 12 2" fill="none" stroke="#422c1d" stroke-width="1.1" stroke-linecap="round" filter="url(#cz-ink)"/>
  </g>

  <!-- === RUSTIC WOODEN LOG BENCH === -->
  <g filter="url(#cz-wc-wash)">
    <rect x="44" y="92" width="9.5" height="19" rx="2" fill="#7c4e28"/>
    <rect x="186" y="92" width="9.5" height="19" rx="2" fill="#7c4e28"/>
    <path d="M25 83 Q120 79 215 83 Q219 89 214 95 Q120 97 26 95 Q21 89 25 83 Z" fill="url(#cz-log)"/>
    <path d="M34 84 Q120 81 206 84" stroke="#fef3c7" stroke-width="1.8" opacity="0.38" fill="none" stroke-linecap="round"/>
    <ellipse cx="26" cy="89" rx="4.4" ry="6" fill="#deb07a"/>
    <ellipse cx="214" cy="89" rx="4.4" ry="6" fill="#cd9a62"/>
  </g>
  <g stroke="#54331a" fill="none" stroke-linecap="round" filter="url(#cz-ink)">
    <path d="M26 83 Q120 79 214 83 M26 95 Q120 97 214 95" stroke-width="1.35"/>
    <path d="M40 87 Q82 85 116 88 M132 86 Q168 89 200 86 M58 92 Q115 91 174 93" stroke-width="0.85" opacity="0.6"/>
    <ellipse cx="26" cy="89" rx="4.1" ry="5.6" stroke-width="1.2"/>
    <ellipse cx="26" cy="89" rx="1.9" ry="2.7" stroke-width="0.7" opacity="0.65"/>
  </g>

  <!-- === LEFT COSSACK (stocky, jolly, sitting left with small glass, looking right) === -->
  <g filter="url(#cz-wc-wash)">
    <path d="M49 87 Q44 98 46 111 Q42 114 45 115.5 L57 115.5 Q60 114 59 110 L60 94 Z" fill="url(#cz-boot)"/>
    <path d="M77 87 Q84 98 85 110 Q89 113.5 87 115.5 L75 115.5 Q73 114 73 110 L71 94 Z" fill="url(#cz-boot)"/>
    <path d="M48 79 Q64 76 80 79 L84 91 L72 93.5 L64 87 L56 93.5 L45 90 Z" fill="#546043"/>
    <path d="M46 53 Q64 47 81 53 Q86 62 87 73 L79 81 L49 81 L42 72 Q42 62 46 53 Z" fill="url(#cz-tunic-a)"/>
    <rect x="57.5" y="49" width="13" height="4.5" rx="2" fill="#6d7a47"/>
    <circle cx="51" cy="39" r="3" fill="#ecb48b"/>
    <circle cx="77" cy="39" r="2.8" fill="#ecb48b"/>
    <path d="M51 35 Q51 25 64 25 Q77 25 77 35 Q77 48 69 51 Q64 52.5 58 51 Q51 48 51 35 Z" fill="url(#cz-skin)"/>
    <circle cx="57.5" cy="42.5" r="3.4" fill="#e57368" opacity="0.42"/>
    <circle cx="71.5" cy="42.5" r="3.4" fill="#e57368" opacity="0.42"/>
    <path d="M83 68.5 L90.5 68.5 L89.4 78.5 L84.1 78.5 Z" fill="#e0f2fe" opacity="0.92"/>
    <path d="M84 73.2 L89.8 73.2 L89.2 78.1 L84.4 78.1 Z" fill="#f59e0b" opacity="0.58"/>
    <circle cx="81" cy="74.5" r="4.1" fill="url(#cz-skin)"/>
    <circle cx="48" cy="75.5" r="4.1" fill="url(#cz-skin)"/>
  </g>
  <g stroke="#4a3120" fill="none" stroke-linecap="round" stroke-linejoin="round" filter="url(#cz-ink)">
    <path d="M47 54 Q64 48 80 54 Q85 63 86.5 72 L79 80 L49 80 L42.5 72 Q43 63 47 54 Z" stroke-width="1.3"/>
    <path d="M52 51 L77 75" stroke="#5f381c" stroke-width="2"/>
    <path d="M49 74.5 Q64 77.5 79 74.5" stroke="#5f381c" stroke-width="2.4"/>
    <rect x="61.5" y="73.6" width="4.6" height="3.2" rx="0.6" fill="#eab308" stroke-width="0.8"/>
    <path d="M51.5 35 Q51.5 48 58 50.8 Q64 52.3 69 50.8 Q76.5 48 76.5 35" stroke-width="1.25"/>
    <circle cx="62" cy="37" r="1.4" fill="#2e1e14" stroke="none"/>
    <circle cx="70" cy="36.8" r="1.4" fill="#2e1e14" stroke="none"/>
    <path d="M58.5 33.8 Q61.5 32 64.5 33.4 M67.5 33.2 Q70.5 31.8 73.2 33.6" stroke-width="1.25"/>
    <path d="M66.2 37.5 Q68.8 39.8 66 41" stroke-width="1.05"/>
    <path d="M55.5 44.5 Q61 40.2 66 43 Q70.8 40.2 75 44.2 Q70.5 46.2 66 44.6 Q61 46.4 55.5 44.5 Z" fill="#6b4428" stroke-width="1"/>
    <path d="M63 47.4 Q66.5 49.4 70 47.2" stroke-width="1.05"/>
    <path d="M83 68.5 L90.5 68.5 L89.4 78.5 L84.1 78.5 Z" stroke-width="1"/>
    <path d="M45 115.5 L57 115.5 Q59.5 114 59 109 L60 95 M74 115.5 L87 115.5 Q88.5 113.5 85 110 L83 95" stroke-width="1.25"/>
  </g>
  <g transform="translate(64 26.5) rotate(-6)">
    <g filter="url(#cz-wc-wash)">
      <path d="M-15.5 0 Q-15.5 -11.5 0 -11.8 Q15.5 -11.5 15.5 0 Z" fill="url(#cz-cap)"/>
      <path d="M-10 -7 Q0 -10 10 -7" stroke="#fef9c3" stroke-width="1.6" opacity="0.35" fill="none" stroke-linecap="round"/>
      <rect x="-13.2" y="-2.4" width="26.4" height="4.5" rx="1.2" fill="#c9433b"/>
      <path d="M-12.5 1.8 Q1 6.2 15 1.8 Q8 7.5 -10 4.6 Z" fill="#2c241e"/>
    </g>
    <path d="M-15 0 Q-15 -11 0 -11.3 Q15 -11 15 0 M-12 2 Q1 6 14.5 1.8" fill="none" stroke="#422c1d" stroke-width="1.15" stroke-linecap="round" filter="url(#cz-ink)"/>
  </g>

  <!-- === ICONIC BOTTLE ON THE BENCH === -->
  <g filter="url(#cz-wc-wash)">
    <path d="M135 55 L139 55 L139.6 63 Q144 67.5 144 74 L144 85.5 L130 85.5 L130 74 Q130 67.5 134.4 63 Z" fill="url(#cz-bottle)"/>
    <rect x="135.2" y="52.4" width="3.6" height="3.1" rx="0.8" fill="#c79256"/>
    <path d="M133 69.5 L133 81.5" stroke="#e2f8b8" stroke-width="1.7" opacity="0.6" stroke-linecap="round"/>
  </g>
  <path d="M135 55 L139 55 L139.6 63 Q144 67.5 144 74 L144 85.5 L130 85.5 L130 74 Q130 67.5 134.4 63 Z" fill="none" stroke="#28422a" stroke-width="1.15" filter="url(#cz-ink)"/>

  <!-- === RIGHT COSSACK (animated storyteller sitting right, cap tilted back) === -->
  <g filter="url(#cz-wc-wash)">
    <path d="M150 87 Q144 98 145 110 Q141 113.5 143 115.5 L155 115.5 Q157 114 157 110 L160 94 Z" fill="url(#cz-boot)"/>
    <path d="M179 87 Q186 98 187 110 Q191 113.5 189 115.5 L177 115.5 Q175 114 175 110 L172 94 Z" fill="url(#cz-boot)"/>
    <path d="M148 79 Q166 76 184 79 L188 91 L175 93.5 L166 87 L157 93.5 L145 90 Z" fill="#546043"/>
    <path d="M149 52 Q166 46 182 52 Q187 62 188 74 L180 81 L150 81 L143 72 Q144 61 149 52 Z" fill="url(#cz-tunic-a)"/>
    <rect x="159" y="48.5" width="13" height="4.5" rx="2" fill="#6d7a47"/>
    <circle cx="177" cy="38.5" r="3" fill="#ecb48b"/>
    <path d="M151 34 Q151 24 164 24 Q177 24 177 34 Q177 47 169 50 Q163 52 157 49.5 Q151 46.5 151 34 Z" fill="url(#cz-skin)"/>
    <circle cx="157" cy="41.5" r="3.4" fill="#e57368" opacity="0.44"/>
    <circle cx="170" cy="41.5" r="3.2" fill="#e57368" opacity="0.38"/>
    <path d="M154.5 26 Q159.5 30 165.5 27 Q160 23.5 154.5 26 Z" fill="#54331d"/>
    <circle cx="145" cy="75" r="4.1" fill="url(#cz-skin)"/>
    <circle cx="183" cy="75.5" r="4.1" fill="url(#cz-skin)"/>
  </g>
  <g stroke="#4a3120" fill="none" stroke-linecap="round" stroke-linejoin="round" filter="url(#cz-ink)">
    <path d="M150 53 Q166 47 181 53 Q186 63 187.5 73 L179 80 L150 80 L144 72 Q145 62 150 53 Z" stroke-width="1.3"/>
    <path d="M166 51 L166 64" stroke-width="1" opacity="0.7"/>
    <path d="M150 74.5 Q166 77.5 180 74.5" stroke="#5f381c" stroke-width="2.4"/>
    <rect x="163.2" y="73.6" width="4.6" height="3.2" rx="0.6" fill="#eab308" stroke-width="0.8"/>
    <path d="M151.5 34 Q151.5 46.5 157 49.5 Q163 51.8 169 50 Q176.5 47 176.5 34" stroke-width="1.25"/>
    <circle cx="157.5" cy="35.8" r="1.4" fill="#2e1e14" stroke="none"/>
    <circle cx="165.5" cy="35.8" r="1.4" fill="#2e1e14" stroke="none"/>
    <path d="M154.5 32.2 Q157.5 30 160.5 32 M163 32 Q166 30.2 169 32.6" stroke-width="1.25"/>
    <path d="M160.5 36.6 Q157.8 39 160.6 40.3" stroke-width="1.05"/>
    <path d="M149.5 42.2 Q154.5 46.2 160.8 42.6 Q167 46 173 42 Q168 40.6 160.8 41.1 Q154 40.4 149.5 42.2 Z" fill="#59351e" stroke-width="1"/>
    <path d="M157.5 46.2 Q161.2 49.2 165.2 46" stroke-width="1.15"/>
    <path d="M143 115.5 L155 115.5 Q157 114 157 109 L159 95 M176 115.5 L189 115.5 Q190.5 113.5 187 110 L185 95" stroke-width="1.25"/>
  </g>
  <g transform="translate(167 25.5) rotate(13)">
    <g filter="url(#cz-wc-wash)">
      <path d="M-15.5 0 Q-15.5 -11.5 0 -11.8 Q15.5 -11.5 15.5 0 Z" fill="url(#cz-cap)"/>
      <path d="M-10 -7 Q0 -10 10 -7" stroke="#fef9c3" stroke-width="1.6" opacity="0.35" fill="none" stroke-linecap="round"/>
      <rect x="-13.2" y="-2.4" width="26.4" height="4.5" rx="1.2" fill="#c9433b"/>
      <path d="M-15 1.8 Q-1 6.2 12 2 Q10 4.6 -8 7.5 Z" fill="#2c241e"/>
    </g>
    <path d="M-15 0 Q-15 -11 0 -11.3 Q15 -11 15 0 M-14.5 1.8 Q-1 6 11.8 2" fill="none" stroke="#422c1d" stroke-width="1.15" stroke-linecap="round" filter="url(#cz-ink)"/>
  </g>
</svg>`;
}
