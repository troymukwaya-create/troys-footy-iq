// ─── CLUB COLOURS ───────────────────────────────────────────────────
// First and second colour of every club we follow, keyed by the short name the
// API sends (backend/constants/leagues.js can override a name). A new club shows
// its badge on slate until it has a line here.

const BLACK = '#17181C', WHITE = '#F4F4F2';

export const CLUB_COLORS = {
  // Premier League
  'Arsenal': ['#EF0107', WHITE], 'Aston Villa': ['#7B1540', '#95BFE5'], 'Bournemouth': ['#DA291C', BLACK],
  'Brentford': ['#E30613', '#FBB800'], 'Brighton': ['#0057B8', WHITE], 'Chelsea': ['#034694', WHITE],
  'Coventry City': ['#59CBE8', '#1D3C6D'], 'Crystal Palace': ['#1B458F', '#C4122E'], 'Everton': ['#003399', WHITE],
  'Fulham': ['#CC0000', WHITE], 'Hull City': ['#F5971D', BLACK], 'Ipswich Town': ['#0044A9', WHITE],
  'Leeds United': ['#1D428A', '#FFCD00'], 'Liverpool': ['#C8102E', '#00B2A9'], 'Man City': ['#6CABDD', '#1C2C5B'],
  'Man United': ['#DA291C', '#FBE122'], 'Newcastle': [BLACK, WHITE], "Nott'm Forest": ['#DD0000', WHITE],
  'Sunderland': ['#EB172B', WHITE], 'Tottenham': ['#132257', WHITE],

  // Championship
  'Birmingham': ['#0000B8', WHITE], 'Blackburn': ['#009EE0', WHITE], 'Bolton': ['#1C2F6B', '#E4002B'],
  'Bristol City': ['#E21C38', WHITE], 'Burnley': ['#6C1D45', '#99D6EA'], 'Cardiff': ['#0070B5', '#D11524'],
  'Charlton': ['#D4021D', WHITE], 'Derby County': [BLACK, WHITE], 'Lincoln City': ['#E5231B', WHITE],
  'Middlesbrough': ['#E11B22', WHITE], 'Millwall': ['#001D5E', WHITE], 'Norwich': ['#FFF200', '#00A650'],
  'Portsmouth': ['#001489', WHITE], 'Preston': ['#1B2A56', WHITE], 'QPR': ['#1D5BA4', WHITE],
  'Sheffield Utd': ['#EE2737', BLACK], 'Southampton': ['#D71920', WHITE], 'Stoke': ['#E03A3E', '#1B449C'],
  'Swansea': [BLACK, WHITE], 'Watford': ['#FBEE23', '#ED2127'], 'West Brom': ['#122F67', WHITE],
  'West Ham': ['#7A263A', '#1BB1E7'], 'Wolves': ['#FDB913', BLACK], 'Wrexham': ['#C8102E', WHITE],

  // La Liga
  'Alavés': ['#0761AF', WHITE], 'Athletic Club': ['#EE2523', WHITE], 'Atlético Madrid': ['#CB3524', '#272E61'],
  'Barcelona': ['#A50044', '#004D98'], 'Celta': ['#8AC3EE', '#E5254E'], 'Deportivo': ['#0079C4', WHITE],
  'Elche': ['#05803C', WHITE], 'Espanyol': ['#007FC8', WHITE], 'Getafe': ['#005999', WHITE],
  'Levante': ['#B4053F', '#005CA5'], 'Málaga': ['#0A74C4', WHITE], 'Osasuna': ['#D91A21', '#0A346F'],
  'Racing Santander': ['#008C45', WHITE], 'Rayo Vallecano': ['#E53027', WHITE], 'Real Betis': ['#0BB363', WHITE],
  'Real Madrid': ['#FEBE10', '#00529F'], 'Real Sociedad': ['#0067B1', WHITE], 'Sevilla': ['#D81E05', WHITE],
  'Valencia': ['#EE7623', BLACK], 'Villarreal': ['#FFE667', '#005187'],

  // Bundesliga
  'Augsburg': ['#BA3733', '#46714D'], 'Bayern Munich': ['#DC052D', '#0066B2'], 'Dortmund': ['#FDE100', BLACK],
  'Elversberg': [BLACK, WHITE], 'Frankfurt': ['#E1000F', BLACK], 'Freiburg': ['#E2001A', BLACK],
  'Hamburg': ['#0A3F86', WHITE], 'Hoffenheim': ['#1961B5', WHITE], 'Köln': ['#ED1C24', WHITE],
  'Leverkusen': ['#E32221', BLACK], "M'gladbach": [BLACK, WHITE], 'Mainz': ['#C3141E', WHITE],
  'Paderborn': ['#005CA8', BLACK], 'RB Leipzig': ['#DD0741', '#001F47'], 'Schalke 04': ['#004D9D', WHITE],
  'Stuttgart': ['#E32219', WHITE], 'Union Berlin': ['#EB1923', '#FFDC00'], 'Werder Bremen': ['#1D9053', WHITE],

  // Serie A
  'Atalanta': ['#1E71B8', BLACK], 'Bologna': ['#A21C26', '#1A2F48'], 'Cagliari': ['#B01028', '#002350'],
  'Como': ['#0B5AA6', WHITE], 'Fiorentina': ['#50329B', WHITE], 'Frosinone': ['#FFE400', '#0062AE'],
  'Genoa': ['#AE1919', '#0A2342'], 'Inter': ['#0B3FBF', BLACK], 'Juventus': [BLACK, WHITE],
  'Lazio': ['#87D8F7', '#15366F'], 'Lecce': ['#FFE600', '#DA1F26'], 'Milan': ['#FB090B', BLACK],
  'Monza': ['#E4002B', WHITE], 'Napoli': ['#12A0D7', WHITE], 'Parma': ['#FFD200', '#1B4094'],
  'Roma': ['#8E1F2F', '#F0BC42'], 'Sassuolo': ['#00A752', BLACK], 'Torino': ['#8A1E03', WHITE],
  'Udinese': [BLACK, WHITE], 'Venezia': ['#F05A22', '#00583D'],

  // Ligue 1
  'Angers': [BLACK, WHITE], 'Auxerre': ['#00529F', WHITE], 'Brest': ['#E2001A', WHITE],
  'Le Havre': ['#71B2E2', '#0E1B45'], 'Le Mans': ['#D9001B', '#F5B800'], 'Lens': ['#EC1C24', '#FFF200'],
  'Lille': ['#E01E13', '#20325F'], 'Lorient': ['#F58113', BLACK], 'Lyon': ['#1D3E8F', '#DA291C'],
  'Marseille': ['#2FAEE0', WHITE], 'Monaco': ['#E51B22', WHITE], 'Nice': ['#D50A14', BLACK],
  'PSG': ['#004170', '#DA291C'], 'Paris FC': ['#12275A', '#6CC5EF'], 'Rennes': ['#E13327', BLACK],
  'Strasbourg': ['#009FE3', WHITE], 'Toulouse': ['#5A2D82', WHITE], 'Troyes': ['#004A99', WHITE],

  // Eredivisie
  'ADO Den Haag': ['#007A3D', '#FFED00'], 'AZ': ['#DB0021', WHITE], 'Ajax': ['#D2122E', WHITE],
  'Cambuur': ['#FFDD00', '#0054A6'], 'Excelsior': ['#E4002B', BLACK], 'Feyenoord': ['#E30613', BLACK],
  'Fortuna Sittard': ['#FFDD00', '#007A3D'], 'Go Ahead Eagles': ['#E4002B', '#FFDD00'], 'Groningen': ['#00893D', WHITE],
  'Heerenveen': ['#005CAB', WHITE], 'NEC': ['#D9001B', '#00843D'], 'PEC Zwolle': ['#0055A4', WHITE],
  'PSV': ['#ED1C24', WHITE], 'Sparta Rotterdam': ['#E4002B', WHITE], 'Telstar': ['#003DA5', WHITE],
  'Twente': ['#E4002B', WHITE], 'Utrecht': ['#E4002B', WHITE], 'Willem II': ['#1D3C8E', '#E4002B'],

  // Primeira Liga
  'Académico Viseu': [BLACK, WHITE], 'Alverca': ['#C8102E', '#1D3C8E'], 'Arouca': ['#FFDD00', '#1D3C8E'],
  'Benfica': ['#E30613', WHITE], 'Braga': ['#DC052D', WHITE], 'Casa Pia': [BLACK, WHITE],
  'Estoril': ['#FFDD00', '#1D3C8E'], 'Estrela Amadora': ['#D9001B', '#00843D'], 'Famalicão': ['#1D3C8E', WHITE],
  'Gil Vicente': ['#D9001B', '#1D3C8E'], 'Marítimo': ['#00843D', '#D9001B'], 'Moreirense': ['#00843D', WHITE],
  'Nacional': [BLACK, WHITE], 'Porto': ['#003DA5', WHITE], 'Rio Ave': ['#00843D', WHITE],
  'Santa Clara': ['#D9001B', WHITE], 'Sporting CP': ['#008057', WHITE], 'Vitória SC': [BLACK, WHITE],

  // Champions League, from other leagues
  'AEK Athens': ['#FFDD00', BLACK], 'Bodø/Glimt': ['#FFE600', BLACK], 'Club Brugge': ['#0078BF', BLACK],
  'FK Kairat': ['#FFDD00', BLACK], 'Fenerbahçe': ['#FFED00', '#163962'], 'Galatasaray': ['#A90432', '#FDB912'],
  'København': ['#003E7E', WHITE], 'LASK': [BLACK, WHITE], 'Olympiakos': ['#D2122E', WHITE],
  'Paphos FC': ['#00A3E0', WHITE], 'Qarabağ Ağdam': [BLACK, WHITE], 'Sabah': ['#0093DD', WHITE],
  'Shakhtar Donetsk': ['#F58220', BLACK], 'Slavia Praha': ['#D7141A', WHITE], 'Slovan Bratislava': ['#2AA9E0', WHITE],
  'Union SG': ['#FFDD00', '#0054A6'], 'Viking': ['#00205B', WHITE],
};
