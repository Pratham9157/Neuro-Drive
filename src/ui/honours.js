/**
 * The list of achievements. vault.js does the counting and pays for them;
 * awards.js shows them.
 *
 * `of` is what is counted: one of the vault's own numbers (rides, earned,
 * spent, owned, album) or something noted along the way (see NR.TALLY).
 */
(function () {
    const list = [
        // ── Behind the wheel ──
        ["Taxi work", "firstride", "Meter's Running", "Everyone starts with one.", "Finish your first ride", "rides", 1, 25],
        ["Taxi work", "ride10", "Regular Driver", "Ten people now know your name.", "Finish 10 rides", "rides", 10, 60],
        ["Taxi work", "ride50", "Part of the Furniture", "The city would look odd without you.", "Finish 50 rides", "rides", 50, 250],
        ["Taxi work", "ride200", "Legend of the Rank", "They tell the new drivers about you.", "Finish 200 rides", "rides", 200, 1000],
        ["Taxi work", "hands10", "Look, Hands On!", "Robots are watching. Show them how.", "Drive 10 rides yourself, without the autopilot", "hands", 10, 150],
        ["Taxi work", "robot25", "Asleep at the Wheel", "Legally, for once.", "Let the autopilot finish 25 rides", "robot", 25, 100],
        ["Taxi work", "hurry5", "Where's the Fire?", "Green is a state of mind.", "Get 5 people in a hurry there on time", "hurry", 5, 120],
        ["Taxi work", "far", "The Long Way Home", "Bring snacks.", "Finish a ride longer than 1.5 km", "longest", 1500, 80, "m"],
        ["Taxi work", "peak5", "Altitude Adjustment", "Ears may pop. Tips may rise.", "Finish 5 rides up or down the mountain", "hillrides", 5, 150],
        ["Taxi work", "night10", "Night Owl", "The city that never sleeps needs a lift.", "Finish 10 rides after dark", "nightrides", 10, 120],
        ["Taxi work", "rain10", "Soggy but Smiling", "Nobody walks in this weather.", "Finish 10 rides in the rain", "rainrides", 10, 120],
        ["Taxi work", "twist3", "Change of Plan", "“Actually, could we go somewhere else?”", "Finish 3 rides where the passenger changes their mind", "twists", 3, 80],
        // ── Chores ──
        ["Chores", "earn500", "Pocket Money", "Enough for lunch. Every day. For a while.", "Earn $500", "earned", 500, 50, "$"],
        ["Chores", "earn2500", "Rainy Day Fund", "Save it for a rainy day. Or buy a duck.", "Earn $2,500", "earned", 2500, 120, "$"],
        ["Chores", "earn10k", "Five-Figure Driver", "Your accountant would like a word.", "Earn $10,000", "earned", 10000, 400, "$"],
        ["Chores", "earn50k", "Cab Tycoon", "You could buy the street. You drive on it instead.", "Earn $50,000", "earned", 50000, 2000, "$"],
        ["Chores", "bigfare", "Keep the Change", "They meant it, too.", "Earn $120 with a single job", "bigfare", 120, 80, "$"],
        ["Chores", "five1", "Five out of Five", "Would ride again.", "Finish a ride with 5 stars", "fives", 1, 25],
        ["Chores", "five25", "Constellation Prize", "Join the dots.", "Finish 25 rides with 5 stars", "fives", 25, 200],
        ["Chores", "five100", "Written in the Stars", "Five of them, a hundred times.", "Finish 100 rides with 5 stars", "fives", 100, 800],
        ["Chores", "four20", "Solid Four", "Not perfect. Very nearly.", "Finish 20 rides with 4 stars or more", "fours", 20, 120],
        ["Chores", "run5", "On a Roll", "Do not look down.", "Get 5 stars on 5 rides in a row", "run5", 5, 150],
        ["Chores", "run15", "Untouchable", "Not a scratch, not a frown.", "Get 5 stars on 15 rides in a row", "run5", 15, 500],
        ["Chores", "keep10", "Smooth Operator", "Coffee stays in the cup.", "Keep 4.5 stars or more for 10 rides in a row", "run45", 10, 200],
        ["Chores", "keep25", "Employee of the Month", "There is a photo of you in the hallway.", "Keep 4.5 stars or more for 25 rides in a row", "run45", 25, 600],
        ["Chores", "clean10", "Mint Condition", "Still smells new.", "Drive 10 rides in a row yourself without a bump", "clean", 10, 250],
        ["Chores", "drive25", "Round the Block", "And round it again.", "Cover 25 km in your taxi", "driven", 25000, 100, "m"],
        ["Chores", "drive150", "To the Horizon", "It keeps moving. So do you.", "Cover 150 km in your taxi", "driven", 150000, 500, "m"],
        // ── Exploring ──
        ["Exploring", "photo1", "Say Cheese", "The first page is the hardest.", "Put 1 photo in the picture book", "album", 1, 25],
        ["Exploring", "photo5", "Obvious Tourist", "Socks and sandals next.", "Put 5 photos in the picture book", "album", 5, 100],
        ["Exploring", "photo10", "Local Guide", "You give directions now.", "Put 10 photos in the picture book", "album", 10, 250],
        ["Exploring", "photo16", "The Whole Picture", "Every page filled. Worth a frame.", "Fill the picture book", "album", 16, 1500],
        ["Exploring", "nightshot", "Long Exposure", "Hold very, very still.", "Take 3 photos after dark", "nightshots", 3, 100],
        ["Exploring", "rainshot", "Wish You Were Dry", "Postcards from a puddle.", "Take 2 photos in the rain", "rainshots", 2, 100],
        ["Exploring", "tour1", "This Way, Please", "Follow the orange umbrella.", "Finish a tour", "tours", 1, 80],
        ["Exploring", "grand", "The Grand Finale", "Sixteen sights, one tired passenger.", "Finish a grand tour", "grands", 1, 400],
        ["Exploring", "walk1", "Stretch Your Legs", "They still work.", "Walk 500 m", "walked", 500, 50, "m"],
        ["Exploring", "walk5", "Taxi? What Taxi?", "Where did you park it again?", "Walk 5 km", "walked", 5000, 300, "m"],
        ["Exploring", "summit", "On Top of the World", "The city fits behind your thumb.", "Reach the hill station", "summits", 1, 100],
        ["Exploring", "bridges", "Bridge Club", "Four members. All very long.", "Cross all four bridges", "bridge", 4, 150],
        ["Exploring", "cable", "Hanging Out", "Do not look down. Or do.", "Ride the cable car", "cablerides", 1, 60],
        ["Exploring", "tunnel", "Tunnel Vision", "There is light at the end. Promise.", "Drive through the tunnel 10 times", "tunnels", 10, 100],
        ["Exploring", "ship", "Ship Happens", "Nothing to do but wave.", "Wait while the bridge opens for a ship", "ships", 1, 60],
        ["Exploring", "monster", "It Was THIS Big", "Nobody at home will believe you.", "See the river monster", "monsters", 1, 100],
        ["Exploring", "firstcar", "Where It All Began", "Three sensors and a dream.", "Find the very first car", "relic", 1, 150],
        // ── Around town ──
        ["Around town", "lamp1", "Lights Out", "It was like that when you got here.", "Knock down a street lamp", "lamps", 1, 10],
        ["Around town", "lamp10", "Sworn Enemy of Lamps", "They talk about you in the dark.", "Knock down 10 street lamps", "lamps", 10, 60],
        ["Around town", "crew3", "Keeping Them in Work", "The crew sends a card every year.", "Have 3 street lamps mended nearby", "mended", 3, 60],
        ["Around town", "tree3", "Tree Hugger", "A little too hard.", "Drive into 3 trees", "trees", 3, 30],
        ["Around town", "shout10", "Making Friends", "They are waving. With one fist.", "Get shouted at 10 times", "shouts", 10, 40],
        ["Around town", "pushin", "After Me, Please", "They were here first. All of them.", "Push to the front of the cable car line", "pushedin", 1, 10],
        ["Around town", "detour5", "Scenic Route", "It is not lost if there is a view.", "Be sent around 5 closed streets", "detours", 5, 80],
        ["Around town", "music", "Windows Down", "The whole street knows this song now.", "Listen to 10 minutes of music", "music", 600, 60, "s"],
        ["Around town", "buy1", "Treat Yourself", "You have earned it. Literally.", "Buy something in the garage", "owned", 1, 40],
        ["Around town", "buy6", "Dressed to Impress", "The taxi. You look fine.", "Own 6 things from the garage", "owned", 6, 200],
        ["Around town", "full", "Too Much Is Just Enough", "Subtle was never the plan.", "Wear something in every slot at once", "worn", 7, 300],
        ["Around town", "hill", "Moving Mountains", "Well, lighting one up.", "Light up the mountain", "lumen", 1, 250],
        // ── Training brains ──
        ["Training brains", "gen10", "It's Alive!", "Some of them, anyway.", "Train 10 generations", "gens", 10, 40],
        ["Training brains", "gen200", "Survival of the Fittest", "Two hundred family reunions.", "Train 200 generations", "gens", 200, 300],
        ["Training brains", "lap", "Full Circle", "And nobody told it how.", "Evolve a brain that finishes a lap", "ailap", 1, 60],
        ["Training brains", "half", "Strength in Numbers", "More of them home than not.", "Have half of a generation survive, once they can lap", "alive", 50, 120, "%"],
        ["Training brains", "most", "Nobody Left Behind", "The crash barriers are bored.", "Have 3 in 4 of a generation survive, once they can lap", "alive", 75, 400, "%"],
        ["Training brains", "faster", "Never Satisfied", "A tenth here, a tenth there.", "See your brains beat their own lap record 10 times", "records", 10, 150],
        ["Training brains", "maketrack", "Road Builder", "Your corners, your rules.", "Draw a track of your own", "drawn", 1, 60],
        ["Training brains", "ownlap", "Home Advantage", "They learned it on your roads.", "Evolve a brain that laps a track you made", "ownlap", 1, 150],
        ["Training brains", "school", "Back to School", "Sit down. Seat belts on.", "Finish a generation at the driving school", "classes", 1, 40],
        ["Training brains", "master", "The Student Becomes the Master", "Now it teaches the traffic.", "Beat the Graduate with a city brain of your own", "master", 1, 600],
        // ── Racing ──
        ["Racing", "race1", "Lights Out and Away", "First one is for free.", "Finish a race", "races", 1, 30],
        ["Racing", "win1", "Checkered Past", "The good kind of past.", "Win a race", "wins", 1, 80],
        ["Racing", "win10", "Serial Winner", "Same time next week?", "Win 10 races", "wins", 10, 300],
        ["Racing", "ace", "Aced It", "All three of them, behind you.", "Win against a field of Aces", "acewins", 1, 250],
        ["Racing", "mine", "Still Got It", "You made it. You beat it.", "Beat the brain you trained", "beatown", 1, 120],
        ["Racing", "proud", "Proud Parent", "They grow up so fast. Faster than you.", "Lose to the brain you trained", "lostown", 1, 50],
        ["Racing", "all3", "Grand Slam", "Three circuits, three trophies.", "Win on every built-in circuit", "circuit", 3, 400],
        ["Racing", "close25", "Paint Swapper", "That was a mirror, once.", "Have 25 near misses", "closecalls", 25, 120],
        ["Racing", "pb5", "Chasing Ghosts", "Yours, mostly.", "Beat your own lap record 5 times", "pbs", 5, 120]
    ];
    const items = list.map(([group, id, name, line, how, of, goal, pay, unit]) => Object.freeze({ group, id, name, line, how, of, goal, pay, unit: unit || "", rank: pay >= 400 ? 3 : pay >= 100 ? 2 : 1 }));
    NR.AWARDS = Object.freeze(items);
    /** Everything that can be noted: numbers that add up, best values, and sets of different things. */
    NR.TALLY = Object.freeze({
        best: Object.freeze(["longest", "bigfare", "alive"]),
        sets: Object.freeze(["bridge", "circuit"]),
        sums: Object.freeze([...new Set(items.map(q => q.of))].filter(k => !["rides", "earned", "spent", "owned", "album", "worn", "longest", "bigfare", "alive", "bridge", "circuit"].includes(k)))
    });
})();
