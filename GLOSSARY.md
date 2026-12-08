# TWRCTRL-style ATC Simulator

A browser-based tower/ground air traffic control simulator. The player controls one Airport at a time, issuing Commands to Aircraft to move them safely and efficiently from stand to airborne (departures) and from final to stand (arrivals). Built to support multiple real-world Airports, starting with ENBR (Bergen Flesland).

## Language

**Airport**:
A single controlled aerodrome instance in the simulator, modeled as a Movement Area Graph plus metadata (runways, Stands, ramps, Procedure Ruleset). The simulator supports many Airports; ENBR (Bergen Flesland) is the first.

**Movement Area Graph**:
The directed graph representing an Airport's taxiways and runways as edges, and intersections, holding points and Stands as nodes. Aircraft Paths and Clearances are expressed as routes through this graph. This structure is what lets a new Airport be added as data, without changing simulation code.

**Stand**:
The physical aircraft parking position an Aircraft is cleared to taxi to or push back from: the only parking-related Movement Area Graph node kind. A Stand may optionally have an attached Gate (see Gate).
_Avoid_: Parking position (too generic), Gate (a different, optional attachment — see Gate), Ramp (that's the apron area a Stand sits on, not a single position)

**Gate**:
The terminal pier door and jet bridge attached to a contact Stand, used for passenger boarding; not itself a Movement Area Graph node or a Clearance target. A Stand with an attached Gate may be addressed in a Command by either its Gate number or its Stand number; a Stand without one must be addressed as a Stand. Real airports (including ENBR) number Gates independently of the Stand they're attached to — they are genuinely different things, not two words for the same spot.
_Avoid_: Stand (different concept), Pier (the building housing multiple Gates, not a Gate itself)

**Command**:
The player's compact shorthand input (our own original token grammar, inspired by but not copied from any existing game) identifying an Aircraft, a Target, and, for ground movement, a Path. Submitting a Command produces a Clearance.
_Avoid_: Instruction (too generic), clearance (that's the result, not the input)

**Clearance**:
The authorization applied to an Aircraft as a result of a Command: what it's allowed to do next (push back, taxi a Path, hold short, line up, take off, land, vacate, etc.).

**Readback Phraseology**:
The realistic ICAO/FAA-style transcript (and later, audio) generated from a Clearance and shown to the player as the simulated radio exchange. Kept separate from the player's Command shorthand so input stays fast while the fiction stays authentic.

**Procedure Ruleset**:
The set of local ground-control rules governing which Commands are legal and how they behave (e.g. whether conditional "line up behind" clearances exist). The MVP ships one Procedure Ruleset: EU/ICAO-style, matching ENBR.
_Avoid_: "Mode" (implies a player-facing toggle; for MVP it's fixed per Airport)

**Aircraft Phase**:
A discrete state in an Aircraft's lifecycle within a Flight that determines which Commands are legal and suggested for it right now (e.g. At Stand, Taxi Out, Holding Short, Lined Up, Takeoff Roll, Airborne for departures; On Final, Landing Roll, Vacating, Taxi In, At Stand for arrivals). Drives the context-aware command suggestions.
_Avoid_: State (too generic, collides with implementation state)

**Flight**:
One Aircraft's single journey through the simulator from its first appearance (at a stand for a departure, or on final for an arrival) to completion (airborne, or parked at its destination stand). A Flight is scored exactly once, when it completes.

**Shift Score**:
The rolling 0-100-ish metric computed from completed Flights' safety and efficiency outcomes, reflecting how well the Controller is running the tower over a Session.
_Avoid_: Performance score, tower rating (earlier working names, superseded)

**Session**:
One fixed-length play instance: a Controller picks a duration (15-120 minutes, fixed increments) and a Traffic Density preset, and the simulator generates Flights accordingly until the shift ends.

**Traffic Density**:
A named preset (Quiet / Normal / Busy / Rush) chosen at Session setup that controls how many Flights are generated per hour.

**Partial Taxi Clearance**:
A Clearance whose Path ends short of the aircraft's ultimate destination (e.g. at an intermediate taxiway node rather than the runway holding point). The aircraft stops there and needs a further Clearance to continue. This isn't a separate mechanic — any Clearance's Path can end at any node in the Movement Area Graph, so a "full" taxi-to-runway Clearance and a "partial" one are the same mechanism with a different endpoint.

**Anticipatory Clearance**:
A Clearance accepted before its preconditions are met, held until the Aircraft reaches the point where it applies, and then auto-executed (e.g. a takeoff clearance issued while an aircraft is still taxiing, which fires once it reaches the runway holding point). Lets the Phase sequence (see Aircraft Phase) be skipped or compressed realistically instead of forcing a stop-and-wait at each Phase.

**Hold Short / Give Way**:
An orthogonal sub-state layered on top of an Aircraft's current Phase, not a Phase itself: the aircraft is stopped at (or yielding at) a point in its Path, independent of which Phase it's otherwise in.
