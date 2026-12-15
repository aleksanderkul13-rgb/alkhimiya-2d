"""Short original cues for the bestiary, potion effects and common interactions."""

CREATURES = {
    "crawler": ("a squat stone-eating cave lizard", "coarse pebble teeth and a dry rasp", "a quick low rocky jaw snap"),
    "moth": ("a giant mica moth", "brittle foil-like wing flutter", "a fast thin fluttering dive"),
    "beetle": ("a cave beetle with a heavy chitin shell", "hard segmented shell clicks", "an abrupt mandible clamp"),
    "shade": ("a shadow larva with little physical mass", "an airy reversed whisper texture without words", "a muted rushing shadow swipe"),
    "frostling": ("a hulking frost troll", "low shaggy breath and ice shifting", "a heavy frozen fist slam"),
    "skater": ("a lean frost hound", "a thin animal snort and paws scraping ice", "a rapid icy canine rush"),
    "wisp": ("a small northern spectral light", "a cold hovering glass whine", "a pinched crystalline pulse shot"),
    "spitter": ("a squat swamp toad", "a wet throat inflating with a short croak", "a compact wet projectile spit"),
    "raptor": ("an agile vine-dwelling reptile", "a clipped hiss and leaf shake", "a quick leap with claws and taut vines"),
    "bloom": ("a snapping carnivorous flower", "wet petals peeling open", "a fleshy snap with a pollen puff"),
    "comet": ("an airborne comet ray", "a thin airy fin sweep with mineral grit", "a comet-like diving rush"),
    "arachnid": ("a large astral spider", "staccato sharp leg clicks", "a quick pounce with brittle claws"),
    "burrow": ("a muscular coal mole", "a short subterranean snuffle through dirt", "a sudden eruption of coal and rubble"),
    "minercrab": ("a crab carrying an old mine lamp", "shell joints and dangling metal", "a sharp charged lantern bolt"),
    "salamander": ("a lava salamander", "a breathy reptile hiss with an ember crackle", "a brief volcanic flame spit"),
    "ram": ("a basalt horned ram", "a low snort and one stone hoof scrape", "an accelerating basalt horn rush"),
    "angler": ("a glowing underwater anglerfish", "a deep wet gill pulse and bubble", "a fast muffled aquatic dart"),
    "tidecrab": ("a heavy tidal crab", "two wet claw clicks", "a sharp wet claw strike and water jet"),
    "smith": ("a massive cavern blacksmith golem", "a huge chain and hammer lifting", "a deep iron hammer strike on stone"),
    "guardian": ("a giant ice sentinel", "a glacier-like chest cracking", "a massive frost slam with a sharp glass top"),
    "warden": ("a colossal forest heart", "slow organic root strain and sap pressure", "a broad woody shock and spore burst"),
    "nova": ("a floating nebula eye", "slow eerie harmonic pressure", "a focused cosmic discharge"),
    "overseer": ("an old industrial mine overseer automaton", "iron gearing winding under load", "a large clattering industrial strike"),
    "inferno": ("a volcanic fire monster", "a cavernous hot breath and coal crackle", "a deep flaming impact with a compact roar"),
    "leviathan": ("a deep-water leviathan", "low pressure whale-like resonance and fins", "a powerful submerged body surge"),
}
POTIONS = {
    "water": "a clean splash of cool liquid taking effect",
    "fire": "a tight orange fire bloom and quick ember sizzle",
    "frost": "a fast rising brittle pattern of ice crystals",
    "shock": "a buzzing sharp arc branching into two tiny crackles",
    "heal": "an organic uplifting little glass resonance with a soft airy tail",
    "acid": "a sharp hiss and gritty fizz of corrosive liquid on metal",
    "venom": "a dense sticky poison bubble and uneasy low hiss",
    "light": "a short clear prismatic sparkle spreading outward",
    "beam": "a precise narrow high energy pulse with short clean decay",
    "guard": "a stone shield locking into place with a close solid thud",
    "leap": "a light rising air flick with a springy release",
    "haste": "two quick bright accelerating air ticks",
    "fury": "a compact fierce heartbeat spike and warm whoosh",
    "split": "one airy magical tone divides into two staggered echoes",
    "ricochet": "a springy metallic note rebounds into a shorter second ping",
    "gravity": "a very short reversed swelling sound with a weighty bass change",
    "sticky": "a cohesive tacky resin squelch and short elastic pull",
}
INTERACTIONS = {
    "flask-throw": "one little hand-size liquid flask spins through air; quick fabric flick and tiny glass rattle",
    "flask-break": "one small thin glass potion bottle breaks on stone, compact brittle crack without a large crash",
    "flask-pour": "a controlled short stream of liquid from a corked vial onto stone",
    "flask-drink": "a tiny uncork and a single quiet sip, restrained and close",
    "flask-spray": "one neat puff from a hand atomizer bellows, a brief wet spray",
    "flask-coat": "a brush lays a thin layer of liquid onto an iron blade, wet soft metallic wipe",
    "flask-latent": "a short restrained magical click as a dormant liquid arms but has not reacted",
    "armor-break": "one defensive plate cracking and shifting, deep clack with brittle detail",
    "blade-swing": "one compact short steel sword cuts through air, dry and without contact",
    "fist-swing": "one close cloth cuff and small glove swish, no contact",
    "sample-collect": "a small suction bulb pulls liquid into a bottle with a tiny cork pop",
    "deposit-collect": "a small solid reagent drops into a leather satchel with quiet foley",
    "book-discovery": "a worn book opens with a page flutter and one clean confirmation tone",
    "gate-unlock": "a heavy stone and bronze lock releases with two slow satisfying clicks",
    "quest-reward": "a soft group of coins and satchel cloth followed by a quiet satisfying bell",
    "menu-tap": "one subdued brass button click with a warm dry transient",
    "quest-talk": "small warm two-note dialogue acknowledgement for a friendly cave explorer",
    "quest-ice-cage": "an old cage of thick blue ice splits open, ice shards fall and settle",
    "quest-traveler": "leather straps tighten and two short boots start walking, a rescued traveler sets off",
    "quest-wait": "a gentle muted wooden two-note warning: the companion is stopping for safety",
    "quest-safe": "warm small brass bell and a door latch reaching a sheltered rescue point",
    "quest-oxygen": "brass diving air valve opens, two soft bubbles and a new steady hiss",
    "quest-plant": "damp woody root unfurls, winding fibres with crisp tiny leaves",
    "quest-lock": "pinned iron mechanism refuses to turn, one low knock and small chain movement",
    "quest-low": "single low bronze resonator note C4, rounded natural struck bell",
    "quest-middle": "single medium bronze resonator note E4, rounded natural struck bell",
    "quest-high": "single high bronze resonator note G5, rounded natural struck bell",
    "quest-drain": "small underground sluice opens, brief downward rush of water and drain gurgle",
}


def extra_cues():
    cues = {}
    for monster, (body, warning, strike) in CREATURES.items():
        cues[f"enemy-{monster}-warn"] = (.53, f"{body} preparing an attack: {warning}; alert cue, no strike")
        cues[f"enemy-{monster}-attack"] = (.78, f"{body}, its actual attack: {strike}; clear impact or motion")
        cues[f"enemy-{monster}-defeat"] = (.92, f"{body} loses strength and falls silent; {warning} fading into a short body collapse")
    for monster in ("smith", "guardian", "warden", "nova", "overseer", "inferno", "leviathan"):
        body, warning, _ = CREATURES[monster]
        cues[f"enemy-{monster}-phase"] = (1.25, f"A short major power-up of {body}: {warning} swells then lands in a strong pulse")
    cues.update({f"potion-{name}": (.77, text) for name, text in POTIONS.items()})
    cues.update({name: (.66, text) for name, text in INTERACTIONS.items()})
    return cues
