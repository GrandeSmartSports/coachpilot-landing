// Rig Card: Washington spots.
//
// CastAI's Washington spot list, turned into pages a batch at a time,
// nearest Bonney Lake first. The page and its list are drawn by
// rigs/index.html (#/wa and #/wa/<id>).
//
// One entry per spot:
//   id, n (name), t (lake, pond, reservoir, river, creek, saltwater, pier,
//   boat_ramp), r (region), la, lo, mi (miles from Bonney Lake, straight),
//   what, fish [names], season (best time of year), times (best time of
//   day), bait [lines], areas (where to fish it), park, access, haz,
//   note (said next to "Check current rules").
// A part the source says nothing about is left out. No season, limit or
// rule is ever written here as fact: the page says to check current rules.
// No knot or rig is named unless the app teaches it.
(function (root) {
  "use strict";
  var RIG = (root.RIG = root.RIG || {});
  var TROUT3 = ["Gold Rooster Tail spinner, 1/8 oz", "PowerBait, chartreuse", "Nightcrawlers"];
  var BASS2 = ["White spinnerbait, 3/8 oz: bass", "Senko, 5 inch, green pumpkin: bass"];
  var RIVER = ["Pheasant Tail nymph, size 14", "Elk Hair Caddis dry fly, size 12: evenings", "Small gold Mepps spinner", "Nightcrawlers, drifted", "Silver spoon, 1/2 oz: coho"];
  var YOUTH = "This water may be limited to youth, seniors and anglers with a disability.";
  RIG.waSpots = {
    total: 321,
    spots: [
      { id: "bonney-lake-pond", n: "Bonney Lake (Pond)", t: "pond", r: "Pierce County", la: 47.1895, lo: -122.1858, mi: 0.9,
        what: "A 17 acre pond in the middle of Bonney Lake. Stocked with rainbow trout. Bass and panfish live here too. Easy for families.",
        fish: ["Rainbow Trout", "Largemouth Bass", "Yellow Perch"], season: "All year. Best March to June.", times: "Early morning and late evening",
        bait: TROUT3.concat(BASS2, ["Wax worms: panfish"]), areas: "Near the boat ramp and along the northwest shore.",
        park: "Limited parking at the WDFW boat ramp off 74th Street E.", access: "Shore and boat. Shallow gravel ramp on the northwest shore. No restroom.",
        haz: "The shallow ramp is hard to use at low water." },
      { id: "bradley-lake", n: "Bradley Lake", t: "pond", r: "Pierce County", la: 47.1611, lo: -122.2842, mi: 4.7,
        what: "A park pond in Puyallup. Stocked with rainbow trout, about 5,400 a year. A good place for a kid's first fish.",
        fish: ["Rainbow Trout", "Largemouth Bass", "Panfish"], season: "All year", times: "Morning",
        bait: TROUT3, areas: "Near the fishing dock.", park: "Bradley Lake Park.", access: "Shore only. Easy bank.", note: YOUTH },
      { id: "carbon-river", n: "Carbon River", t: "river", r: "Pierce County", la: 47.104, lo: -122.205, mi: 5.1,
        what: "Flows into the Puyallup. Fall salmon and winter steelhead below Voight Creek. The Foothills Trail walks you to several spots.",
        fish: ["Chinook Salmon", "Coho Salmon", "Pink Salmon", "Winter Steelhead"], season: "Salmon: September to December. Steelhead: December to March.", times: "Early morning",
        bait: RIVER, areas: "Below the mouth of Voight Creek. The McCutcheon Road access.",
        park: "Pulloffs along SR 162. Foothills Trail parking.",
        access: "Shore only. About 2 miles south of Orting on SR 162, near the mouth of Voight Creek. McCutcheon Road and the Foothills Trail reach the bank.",
        haz: "Slippery rocks. Fast current.", note: "Watch for closures on this river." },
      { id: "uncle-johns-pond", n: "Uncle John's Pond", t: "pond", r: "Pierce County", la: 47.1625, lo: -122.074, mi: 5.4,
        what: "A small pond beside SR 410 between Buckley and Bonney Lake. About 500 trout go in each spring. Easy bank for kids.",
        fish: ["Rainbow Trout"], season: "April to June", times: "Morning",
        bait: TROUT3, areas: "Anywhere along the bank.", park: "Small lot at Uncle John's RV Park.",
        access: "Shore only. South side of SR 410 at 262nd Avenue. Easy bank all the way around." },
      { id: "decoursey-pond", n: "DeCoursey Pond", t: "pond", r: "Pierce County", la: 47.1868, lo: -122.3218, mi: 6.4,
        what: "A small pond in Puyallup. Stocked with rainbow trout in past years.",
        fish: ["Rainbow Trout"], season: "Late April to October", times: "Morning",
        bait: TROUT3, areas: "Along the open shore.", park: "DeCoursey Park.", access: "Shore only.", note: YOUTH },
      { id: "white-river", n: "White River", t: "river", r: "Pierce County", la: 47.266, lo: -122.229, mi: 6.5,
        what: "A glacier river that joins the Puyallup near Sumner. The water often runs milky. Salmon and steelhead still run it.",
        fish: ["Chinook Salmon", "Coho Salmon", "Pink Salmon", "Steelhead"], season: "Salmon: August to December. Steelhead: December to March.", times: "Early morning, and when the water clears",
        bait: RIVER, areas: "Where it meets the Puyallup, best for pinks in odd years. Open stretches near Pacific.",
        park: "Pulloffs near Pacific and Sumner.", access: "Shore only. Get on near Pacific and Sumner.",
        haz: "Very cold water. Dangerous at high flows. Milky water hides the bottom." },
      { id: "surprise-lake", n: "Surprise Lake", t: "lake", r: "Pierce County", la: 47.2464, lo: -122.3016, mi: 7.2,
        what: "A small lake in Milton. Stocked with rainbow trout in spring. Bass too. Popular with families.",
        fish: ["Rainbow Trout", "Largemouth Bass"], season: "Late April to October", times: "Early morning",
        bait: TROUT3, areas: "Near the fishing dock and the park shore.", park: "Surprise Lake Park.",
        access: "Shore only. The park has bank access and a fishing dock.", haz: "Crowded on opening day." },
      { id: "mill-pond-auburn", n: "Mill Pond (Auburn)", t: "pond", r: "King County", la: 47.282, lo: -122.215, mi: 7.4,
        what: "A small community pond in south Auburn. Stocked with rainbow trout.",
        fish: ["Rainbow Trout"], season: "Late April to October", times: "Morning",
        bait: TROUT3, areas: "All around the pond.", park: "Parking nearby.", access: "Shore only.", note: YOUTH },
      { id: "five-mile-lake", n: "Five Mile Lake", t: "lake", r: "King County", la: 47.2728, lo: -122.2857, mi: 8.1,
        what: "A lake between Auburn and Federal Way. Stocked with rainbow trout. Bass and bluegill too.",
        fish: ["Rainbow Trout", "Largemouth Bass", "Bluegill"], season: "Late April to October", times: "Early morning",
        bait: TROUT3.concat(BASS2, ["Wax worms: panfish"]), areas: "The park shore and near the inlets.", park: "Five Mile Lake Park.",
        access: "Shore and boat. The park has bank access, a small boat launch and facilities." },
      { id: "lake-killarney", n: "Lake Killarney", t: "lake", r: "King County", la: 47.2863, lo: -122.2908, mi: 9.0,
        what: "A lake between Auburn and Federal Way. Stocked trout, plus bass, perch, bluegill and catfish.",
        fish: ["Rainbow Trout", "Largemouth Bass", "Yellow Perch", "Bluegill", "Brown Bullhead"], season: "All year", times: "Early morning for trout. Evening for catfish.",
        bait: TROUT3.concat(BASS2, ["Cut shad: catfish"]), areas: "Weeds for bass. Open water for trout.", park: "Small lot at the access.",
        access: "Shore and boat. Public access with a small boat launch." },
      { id: "lake-geneva", n: "Lake Geneva", t: "lake", r: "King County", la: 47.2916, lo: -122.2813, mi: 9.1,
        what: "A small lake southwest of Auburn off SR 18. Stocked with rainbow trout in spring. Bass and bluegill too.",
        fish: ["Rainbow Trout", "Largemouth Bass", "Bluegill"], season: "Late April to October", times: "Early morning",
        bait: TROUT3, areas: "Open water for trout. The shore for bass.", park: "Small lot at the WDFW boat ramp.",
        access: "Shore and boat. WDFW boat ramp on the northwest shore." },
      { id: "lake-holm", n: "Lake Holm", t: "lake", r: "King County", la: 47.3029, lo: -122.1267, mi: 9.1,
        what: "A 20 acre lake about 10 minutes east of Auburn. Stocked with trout in spring. Bass too.",
        fish: ["Rainbow Trout", "Largemouth Bass"], season: "Late April to October", times: "Early morning",
        bait: TROUT3.concat(BASS2), areas: "The southeast shore and open water.", park: "Small lot at the WDFW access on SE Lake Holm Road.",
        access: "Shore and boat. WDFW access at the southeast end. Good bank fishing and a small boat launch." },
      { id: "north-lake", n: "North Lake", t: "lake", r: "King County", la: 47.3042, lo: -122.291, mi: 10.1,
        what: "A small, quiet lake in Federal Way. Stocked with rainbow trout in spring. Bass and perch too.",
        fish: ["Rainbow Trout", "Largemouth Bass", "Yellow Perch"], season: "Late April to October", times: "Early morning",
        bait: TROUT3.concat(BASS2, ["Wax worms: panfish"]), areas: "The shore you can reach.", park: "Limited street parking.",
        access: "Shore only. Public access is limited." },
      { id: "lake-dolloff", n: "Lake Dolloff", t: "lake", r: "King County", la: 47.3259, lo: -122.2872, mi: 11.3,
        what: "A small lake between Federal Way and Auburn. Known for big largemouth bass. Stocked with trout. Crappie and perch too.",
        fish: ["Largemouth Bass", "Smallmouth Bass", "Rainbow Trout", "Black Crappie", "Yellow Perch"], season: "All year", times: "Early morning and evening for bass",
        bait: TROUT3.concat(BASS2, ["Wax worms: panfish"]), areas: "Shore cover for bass.", park: "Small lot at the access.",
        access: "Shore and boat. Small access with a boat launch." },
      { id: "lake-morton", n: "Lake Morton", t: "lake", r: "King County", la: 47.3244, lo: -122.0793, mi: 11.3,
        what: "A lake four miles west of Black Diamond. Trout go in soon after May 1. Largemouth bass too.",
        fish: ["Rainbow Trout", "Largemouth Bass"], season: "Late April to October", times: "Early morning",
        bait: TROUT3.concat(BASS2), areas: "Open water for trout. Shore cover for bass.", park: "Small lot at the WDFW boat ramp on the northwest shore.",
        access: "Shore and boat. WDFW boat ramp on the northwest shore." }
    ]
  };
})(typeof window !== "undefined" ? window : globalThis);
