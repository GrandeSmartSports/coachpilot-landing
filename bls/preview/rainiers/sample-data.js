/* SAMPLE DATA ONLY. Invented names. Replace this one file with real sales and both pages update. */
(function (root) {
  var config = {
    price: 28,            // dollars per ticket
    leagueShare: 8,       // dollars per ticket the league keeps
    eventDate: '2027-06-11' // TO BE CONFIRMED
  };
  var teams = {
    'Tee Ball': ['TB Pirates', 'TB Lions', 'TB Eagles'],
    'Baseball A': ['A Padres', 'A Giants', 'A Rockies'],
    'Baseball AA': ['AA Mariners', 'AA Cubs', 'AA Dodgers'],
    'Baseball AAA': ['AAA Astros', 'AAA Rangers', 'AAA Twins'],
    'Baseball Majors': ['Majors Yankees', 'Majors Braves', 'Majors Reds'],
    'Softball Coach Pitch': ['CP Sparks', 'CP Comets', 'CP Storm'],
    'Softball AA': ['SAA Thunder', 'SAA Blaze', 'SAA Hawks'],
    'Softball AAA': ['SAAA Aces', 'SAAA Vipers', 'SAAA Wolves'],
    'Softball Majors': ['SM Lightning', 'SM Titans', 'SM Cobras']
  };
  var divisions = Object.keys(teams);
  var firsts = ['Avery','Mason','Harper','Eli','Nora','Wyatt','Ruby','Jack','Lila','Owen','Piper','Cole','Sadie','Finn','Maya','Reid','Ivy','Luke','Tessa','Gus'];
  var lasts = 'BCDGHKLMPRSTW';
  function playerFor(team, i) { var h = 0, k; for (k = 0; k < team.length; k++) { h = (h * 31 + team.charCodeAt(k)) % 9973; } var slot = (i * 7) % 4; return firsts[(h + slot * 3) % firsts.length] + ' ' + lasts.charAt((h + slot) % lasts.length) + '.'; }
  var orders = [];
  var seed = 7;
  function rnd() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
  for (var i = 1; i <= 60; i++) {
    var d = divisions[Math.floor(rnd() * rnd() * 0 + rnd() * divisions.length)];
    var tl = teams[d];
    var t = tl[Math.floor(Math.pow(rnd(), 1.6) * tl.length)];
    var qty = 1 + Math.floor(rnd() * 6);
    var day = Math.min(27, 1 + Math.floor(Math.pow(rnd(), 0.8) * 27));
    var mm = day > 14 ? '03' : '02';
    var dd = day > 14 ? day - 14 : day;
    orders.push({
      id: 'R' + (1000 + i),
      buyer: 'Sample Family ' + i,
      email: 'family' + i + '@example.org',
      division: d,
      team: t,
      player: playerFor(t, i), // the player who gets credit for the sale
      qty: qty,
      paid: qty * config.price,
      date: '2027-' + mm + '-' + (dd < 10 ? '0' + dd : dd),
      sent: i <= 38 || rnd() < 0.15
    });
  }
  orders.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  var out = { config: config, orders: orders, divisions: divisions };
  root.RAINIERS_DATA = out;
  if (typeof module !== 'undefined' && module.exports) module.exports = out;
})(typeof window !== 'undefined' ? window : globalThis);
