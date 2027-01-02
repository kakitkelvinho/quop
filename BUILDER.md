# Tabletop (the builder) — design brief

The builder is called the **Tabletop** on the site, one of the three tools in its
Builder section (the others are Thin Film, `/builder/thinfilm`, and Slides,
`/builder/slides`, described under [Slides](#slides); `/builder` lets you pick), and lives at `/builder/tabletop` (the old `/experiment` and
`/experiment/builder` redirect there). In code and in this brief it is still
"the builder". It is a layout notebook for an
optical table, not a simulator: you place real bench parts on a millimetre
grid, arrange them, and record the route light takes between them.

## Who it is for

Both of QUOP's audiences at once (see `PRODUCT.md`):

- **In the lab** — sketch a setup before touching a post, check that an arm
  physically fits on the board, and get a delay line's path length and time of
  flight without doing the arithmetic by hand.
- **From outside** — an interactive way to see what an optics bench is made of.
  Copy is kept to names and short key hints: parts carry no descriptions, and
  nothing names a real lab's experiment, sample or supplier.

## Decisions

**Real millimetres, everywhere.** The table plane is XZ, +Y is height, one unit
is one millimetre. The table has no edge: a layout is as large as its parts
make it. A guard 5 m out from the origin only stops a runaway drag. Positions snap to a 25 mm grid
(Shift for 5 mm) because that is what a breadboard's hole pattern gives you,
and rotation snaps to 15°. The numbers in the inspector are the
numbers you would set on a real bench.

**An axis gizmo says which way X, Y and Z run.** A small red, green and blue
triad sits bottom right, left of the camera button, and turns with the camera:
X and Z run along the table, Y is up, the same axes as the inspector's numbers.
It is not in a PNG export.

**Height per component, 100 mm by default.** Every component has its own
height: its optical centre above the breadboard, in mm. A new part lands at
the lab's beam height, 100 mm, the height its posts are cut for. Raising or
lowering a part changes the length of its post (or the plates a laser stands on); the part
itself never scales. The lowest height is where the post runs out, or where a
floating part meets the table; the ceiling is 300 mm. A spectrometer's
height is its input port's (50–300 mm); its box stands on the table and is
drawn as tall as the port needs. The time tagger is the exception: it sits on
the table with its inputs at 27 mm. Traced light can climb between aimed
mirrors at different heights; its path length and time of flight are 3D.

**A search box finds anything by name.** ⌘K / Ctrl K, `/` outside a text field, or the search field at the top centre opens a box near the top of the table, as Spotlight does. It finds the parts on the table, the kinds of part to add, beams, frames, groups, commands and the Show toggles, by name, synonym or a near miss; Enter runs the top match. A part on the table comes before adding another of its kind. Its scoring matches levtrap's search box, so both tools answer the same words the same way.

**Beams are traced.** Light leaves each Laser source and meets Component
surfaces in 3D. Mirrors reflect, Beam cubes split it, and apertures can be
missed. Every lit laser draws all of its light as tubes whose size and brightness
follow the trace. Clicking a branch lets you hide it or set its label and colour;
a saved Beam records those overrides. When an older
saved path disagrees with the trace, it stays drawn for editing.

**Polarization changes the traced power.** A Laser starts with an editable
linear polarization angle. Turning a λ/2 plate's fast axis rotates that
polarization; a polarizing Beam cube sends local P through and reflects local
S, while an older or non-polarizing cube still divides power 50/50. A
Polarizer projects onto its transmission axis and removes the rejected power.
Those axes are adjusted by turning the part around its optical axis in the
Inspector under **Optics**. A standalone Faraday rotator has an editable
**Polarization rotation**, and a Mirror can have a specified S/P phase difference,
on top of what an ideal metal mirror does: it cancels the field along its glass,
so circular light changes hand. Each route's power is a fraction of its Laser's output. The trace does not recombine branches for interference.

**A laser's beam has a size.** Under **Beam** in a laser's inspector, set its waist radius (the 1/e² intensity radius, 0.005–20 mm, 0.5 by default), where the waist lies (mm past the output face; negative inside the laser; 0 by default), its wavelength (200–5000 nm, 780 by default) and M² (1–10, 1 by default). The trace carries that beam down every branch as a Gaussian beam by its complex beam parameter, and a lens refocuses it as the thin-lens ABCD law says. Nothing else changes the beam's size: a mirror, window, waveplate or beam cube leaves it alone (their glass counts as air), and a tilted lens does not make it astigmatic. A part whose aperture would pass under 99% of the beam's power is listed in **Traced Beam checks** as clipping it, and the light that leaves it carries only the share that got through. A round part's aperture is its radius, a square one's its smaller half-side, and a tilted part sees the beam stretched by 1/cos of its angle, which overstates a little. Select any part the light reaches and open **Live light** in its inspector to read the beam's radius there: at the part's face for a part the light passes through, or on arrival for a detector. The four fields are saved from setup version 26; an older laser opens with the defaults.

**A Monitor shows the light anywhere on it.** Add a **Monitor** (parts panel, Detection; search also finds it as screen, card or beam profiler) and drop it on traced light: within 5 mm it snaps on, takes the light's height and turns square to it, like a 1″ card. It has no surfaces, so the trace passes through it unchanged, and a Setup can hold any number. Select it to see what a beam profiler would: the card with every spot that lands on it, in its laser's colour, intensities added (no fringes); x and y profiles with their 1/e² radii; each beam's envelope along the light, solid over the leg it is on, with its waist and Rayleigh range marked; and per spot its heading and power (in mW when its laser's **Power** is set, with its share of the laser), path length and time of flight ($t = L/c$, geometric), offset on the card, polarization, radius, waist (size and how far ahead or behind), Rayleigh range and wavefront. On the card each spot carries ⊙ or ⊗ and its polarization: the card is drawn facing the light it settled on, as a profiler sees it, so that light comes toward you (⊙) and light running back the other way goes away (⊗), and the field's ellipse or double arrow is drawn as seen from that side, its arrowhead giving the turning sense. Spots that land on one another, as light that came back, have their marks set side by side, and each pass's line starts with its ⊙ or ⊗. Between two lenses the waist reads the same from anywhere on the light, which is how to find a focus. Where two paths from one laser meet, each is named after the first part where they differ ("via M1"), or "pass 1 / pass 2" for light that came back, with their Δ path, Δ time and the overlap of their fields, $\eta = |\int E_1 E_2^*|^2 / (\int|E_1|^2 \int|E_2|^2)$, which bounds the fringe visibility. Light from different lasers is never compared, nor is light of different wavelengths: a spot of doubled light is named by its wavelength. The Light panel lists each Monitor's headline; one with no light is listed under checks as "no light here". A Monitor is never a Beam stop or an aim target, does not move when the light does, and **Show → Monitors** hides them from the table and a PNG. Monitors are saved from setup version 28; an older file has none.

**Beam drawing v2** (#463), with glowing light, quiet underlined labels and muted mounts. The earlier view that `?beams=1` opened is retired; an old link to it opens this one. A traced leg is drawn as a tube whose radius follows the beam's 1/e² radius along it, $r_\text{drawn}(z) = \mathrm{clamp}\big(k\,w(z),\ 0.4\ \text{mm},\ 12\ \text{mm}\big)$, so a lens's focus shows as a waist in the tube. Its halo reaches 1.5 mm past the tube (3 mm when selected). How bright it is follows its power in mW, anchored to the visible continuous-wave laser safety classes (IEC 60825-1), so brightness says roughly how dangerous the light is:

| Leg power | Class | Drawn as |
|---|---|---|
| under 1 mW | 2 | a faint line with a dim glow, opacity down to 0.25 at 0.01 mW |
| 1–5 mW | 3R | the halo grows in |
| 5–500 mW | 3B | the full glow |
| over 500 mW | 4 | a wider halo and bloom |

Within a band it changes smoothly with $\log_{10}$ of the power (`beamLevel` in `beam-drawing.ts`). Every class glows a little, since light with no glow reads as a coloured tube; at night the light's core adds to what is behind it, as light does, rather than tinting it. By day the core is drawn as light rather than a solid: its colour is hottest down the middle and it fades to nearly clear at its edges, so the table and parts show through. Power sets how hot and how wide that centre is (none for Class 2, broad for Class 4), and Class 4 also gets a wider, denser halo. A leg's power is its laser's **Power** times its share of that output. A laser with no Power set draws its light at full glow, its opacity falling with its share $P$ as $1 + 0.25\log_{10} P$, to a floor of 0.25 at 0.1%. The factor $k$ is the Setup's **Beam size**, set from a box in the Show row (×1 to ×20 in even ratio steps, ×4 by default); the status bar reads "beams ×k" when it isn't ×4. Real sizes are read on a Monitor, never off the drawing. Beam size is saved from setup version 30 as `beamSize`, only when it isn't 4. In this view a lit laser draws all of its light, each leg once, and the faint guides are gone; a laser switched off draws none. Clicking light selects its **branch** (the route from its laser to where that light ends). The Branch inspector shows its traced length and time of flight, and offers **Hide this branch**, a name and a colour. Nothing is saved for a branch until one of those is set; then it is saved as a Beam along the branch. **Reset to the laser's light** removes that Beam. Hovering a laser, on the table or in the Light panel, sketches all of its paths faintly, as they would run were it on, so a laser switched off still shows where its light goes.

**Power is read, not printed.** As on a real table, the light's brightness says roughly how much runs down each arm (see the bands above), and a number appears only on a Monitor: its spot readouts and its Light panel headline give mW when the laser's Power is set, and a share of the laser otherwise. Nothing on the table or in the Branch inspector prints a power.

**The Light panel** lists, top to bottom: **Lasers**, one row each with an on/off switch, its colour, name, wavelength and Power when set, and a "N hidden" button when some of its branches are hidden (each click selects the next, so **Show this branch** can bring it back); **Monitors** with their headline readouts; **Drawn**, the hand-drawn Beams, to select, hide or delete; and **Checks**, every Traced Beam check, each selecting its part. Readouts live on Monitors. Nothing on the table marks a direction or a polarization: a Monitor says which way light crosses it and how it is polarized.

**A laser can be switched off, and given a power.** The rocker switch on top of every laser's head, or **Laser** at the top of **Beam** in its inspector, switches it like a shutter; a click on the rocker leaves the selection alone, and its LED and rocker show the light's colour while it is on. Switched off, its emitter goes dark, none of its light is traced or drawn, Monitors read nothing from it, and a saved Beam that starts at it is neither drawn nor listed under Drawn. **Power** sets its output in mW (0.001–100 000); empty means unknown, and powers along the light stay shares of the laser's output. The file saves an off laser as `on: false` and the power as `powerMw`, from setup version 29; an older laser opens on, with no power set.

**A laser's head can be short.** The inspector's **Body length** under **Dimensions** (20–200 mm, 96 by default) sets how long the laser's head is, from a diode module's small housing to a long tube. Only the length changes: the 40 mm cross-section, the emitter and the arrow keep their size, and the plates or plinth under it shorten with it. A laser is placed by its output face, so changing the length never moves the beam: the head grows or shrinks behind the face, and the selection ring follows it (never smaller than a mirror's). Height is set separately, as for any part. A fibre leaves the arrow's tip and a cable the head's back, at any length. The length is saved from setup version 23; an older laser opens at 96 mm.

**Path length is the payoff.** Traced segments have real 3D lengths, so
their total length and vacuum time of flight fall out. Both are
shown per route, which is the number a pump–probe delay line is actually built
around. A laser source can also carry a built-in path (0–100 000 mm, set in
its inspector, empty for none): light it adds before the aperture, such as a
folded or internal delay, so a long beam does not need the laser placed far
along the table. It counts once, in a beam that starts at that laser; a laser
anywhere later in a path adds nothing. The beam's length, its time of flight
and its row in the beams box all include it, and its inspector says how much
came from inside the laser. The beam is still drawn from the aperture.

**A beam meets each part at its reference point, and a part with a port is
placed by it.** The beam is drawn to, and measured to, a fixed point on the
part. For most parts that is the optical centre. Where it isn't, the rule is
the ruler's: the reference point is the first surface a ruler laid along the
beam touches, the part's port. A laser's is its opening, the emitter's output
face (56 mm in front of its body's centre), so a beam that starts there is
drawn and measured from where the light leaves it, not from inside the head;
a built-in path still counts on top. A fibre collimator's is its lens
window (10.5 mm in front of its centre), whether the beam leaves the fibre
there or is coupled into it. A photodiode's is its chip
(2.15 mm in front of its centre, at the back of its cup), a camera's the front
of the camera, its C-mount ring face (23 mm), a spectrometer's its entrance
port (62 mm), a single-photon detector's its fibre receptacle (30.5 mm). An
objective's is the outer face of its threaded plate (29 mm behind its centre,
on the side away from the tip), whichever side the beam comes from.
Each offset is fixed per type and turns with the part. Since scene version
10 a part with a port is placed, snapped to the grid, saved and turned by
that port, and its body is drawn behind it, so the distance between two
parts' positions is the beam between them: a laser at x = 0 and a
spectrometer at x = 300 are joined by 300 mm of beam. A detector turned to its
light keeps its port still and swings its body behind it. The selection ring,
label, box select, framing the view and a connection's stub still go by the
body's centre (`bodyCentre`). Setups saved before version 10 were saved by
centres and open with each such part moved to its port, so they draw exactly
as before; before the ports existed at all, beams measured a few millimetres
differently at a detector, 56 mm longer from a laser and 10.5 mm longer at a
fibre collimator.

**A hand-drawn Beam** is a saved path that disagrees with the trace. It uses its
width (a diameter in millimetres, 0.5–10 mm, 2 mm by default), opacity (10–100%)
and Direction arrow On or Off setting, edited in its inspector; Off leaves it as
its soft glow, with no bright core.

**Lengths show every traced span.** Show → Lengths labels each unique span
between Components reached by traced light.
Each label uses the Components' Reference points and their 3D distance; the
lengths are drawing aids and do not include an internal laser path or delay line.

**Hide a beam for a figure.** Select its light and choose **Hide this branch**; the Light panel's **N hidden** button finds hidden branches so they can be shown again. A hand-drawn Beam's row in the Light panel has an eye
button that hides or shows it on the table, to drop a reference arm out of a
PNG without deleting it. Hiding changes the drawing only: its traced branch
and any hand-drawn path are absent from the view and export, but its row stays
in the box, dimmed, with its length. Hiding changes no Component orientation.
Selecting a hidden hand-drawn Beam draws it on screen as a faint glow, with no core and no
Direction arrow, so you can see what you are editing; the export still leaves it out. Hidden is
saved with the setup (scene version 4; older setups open with every beam
shown) and each toggle is one undo step.

**Frames mark areas.** A frame is a labelled outline drawn flat on the table
under everything, to mark one breadboard or an enclosure: a rectangle, or a
right-angled shape such as an L or a U, its sides always along x or z. It is a
drawing aid only: it constrains nothing, and parts need not be inside it. The
dashed-rectangle button beside Draw a beam starts drawing one, a mode like Draw
a beam. Drag on the table for a plain rectangle, or click to place corners:
each new side runs along x or z, whichever way the pointer has moved further,
its corner on the grid (`⇧` for fine steps). A dashed preview shows the next
side and, fainter, the way back to the first corner, with an elbow where the
two don't line up, and a note beside the pointer reads the outline's overall
size in mm. The mode badge shows the keys that apply: before the first corner,
drag for a rectangle; after it, a drag pans and Enter finishes. Double-click,
click the first corner or press Enter to
finish: the closing side and any elbow are added for you. `⌫` removes the last
corner and Esc cancels. A side that would cross, touch or run back along the
outline drawn so far is refused: the preview turns red and dotted, the corner
is crossed out, the note beside the pointer says why, and the click isn't
taken (a refused click is then said in the status line, which a screen reader
reads out; hovering alone isn't). The same goes for the closing side, so an
outline can't be finished crossing itself (other frames don't count; frames
may overlap). While drawing, parts and other frames ignore clicks, so a corner
can go on top of a part. The finished frame is held to a saved one's limits
(sides at least 10 mm, at most 5000 mm overall), arrives as one undo step and
opens in the inspector with its Label field focused (not on a touch screen,
where the keyboard would cover it), where you set its label and colour
and switch its Fill: on (the default), it is a tint of its colour inside a
solid edge; off, it is the coloured outline alone, on screen and in the PNG.
While Fill is on, a **Fill opacity** slider sets the tint from 1% to 100%
(solid, a breadboard drawn as a block of colour); the default is a faint
3.5%, and selecting a faint frame deepens it a little. Each drag of the
slider is one undo step.
A rectangle also has its width and depth there, which resize it from its
back-left corner; any other shape shows its overall size, read-only ("850 ×
250 mm overall"). The label sits on the back-left corner (the back-most, then
left-most). Pressing the edge of an unselected frame selects it and drags it
whole, its back-left corner on the grid (the inside lets clicks and drags
through, so a frame never blocks the table or the parts in it). A selected
frame shows a handle on each corner and reshapes instead: drag a side in or
out, perpendicular to itself, and the sides either side of it stretch or
shrink; drag a corner, and both sides that meet there stay along x and z, so
the corners at their far ends slide with it. Both snap to the grid (`⇧` for
fine steps). A drag stops at the last valid outline, so the outline never
folds or crosses itself and keeps every side at least 10 mm and the whole at
most 5000 mm across; the one gap it crosses is onto a side that vanishes, as
when an L's foot is pushed flush with its long side and the L becomes a
rectangle, which gets its width and depth back in the inspector. Alt-drag or
the arrow keys move a selected frame whole. Each drag is one undo step, from
its first real change. Each frame has a row in the Frames box under the beams
box, with an eye to hide it from the view and the PNG and a trash button; drag
a row to reorder the list, as in the beams box; a selected hidden frame shows
as a faint outline on screen, not in the export. Frames are saved with the
setup (scene version 5; older setups open with none), and so is a frame's
Fill, stored only when off (scene version 6; older frames open filled), and
its fill opacity, `fillOpacity` from 0.01 to 1, stored only when it isn't the
default (scene version 9; older frames open at the faint default).
Since scene version 7 a frame is saved as its `corners`, `[x, z]` in mm,
from the back-left corner and clockwise in the top-down view; older frames,
saved as a centre, width and depth, open as that rectangle's corners, and the
parser still reads that form in any version for hand-written files. An
outline no frame can have (a slanted side, one crossing itself, fewer than 4
corners, a side under 10 mm, over 5000 mm overall, junk values) opens as the
rectangle around it rather than being dropped. Hiding, showing and each Fill
switch are one undo step.

**A setup brief for an AI assistant.** AI brief, in the ? menu at the top
right, opens the setup brief: Markdown instructions an
author pastes into an AI assistant so it writes a setup file for the experiment
they describe, which then opens in the Setup JSON panel like any other: the brief asks
for a downloadable `.json` file, or the JSON alone in one code block to paste. The panel shows
the brief with **Copy** (to the clipboard, confirmed in the status line) and
**Download .md**; Esc or its close button shuts it. The brief tells the
assistant to ask about anything unclear and then reply with one JSON file and
nothing else, and sets out the conventions (millimetres, the x–z table at
height 0, the beam height, how rotations turn a part, unique ids), the file's
shape at the current scene version, every component type with its heights and
own fields, and a worked example (laser, mirror, lens, photodiode, one beam,
one L-shaped frame).
It is generated in `setup-brief.ts`: the types and their defaults come from
`types.ts`, so a new type appears in it with no extra work, and a new saved
field doesn't typecheck until the brief has a line for it. A test opens the
example with the setup parser and checks every component and beam survives,
unchanged.

**Round beams.** A beam's core is drawn as a lit tube along each leg, so it
reads as light passing through the parts rather than a flat stroke. Its halo
is a wider translucent tube that is densest facing you and fades to nothing at
its edge, so the glow has depth instead of being one flat band of colour.

A beam's inspector switches its **Direction arrow** On or Off. Off hides the
arrow and, as the earlier *No arrow* did, draws the beam as its soft halo
alone, with no core, closer to how a laser really looks and quieter on a busy
layout; the halo is stronger then, and still follows the beam's width and
opacity. It is saved with the beam as `arrows: false`, the same field and
meaning as before, so saved setups draw as they did; there is no table-wide
switch. The beam being drawn always keeps its core and arrows.

**A part in a beam snaps back onto its line.** Dragging a part that is a stop in
the middle of a beam, it locks onto the straight line between the stops before
and after it once it is within 5 mm of that line (in the table plane; its height
is untouched), and a dashed guide is laid on the table under the line while it
is locked. The grid point is projected onto the line and rounded to 0.01 mm, so
on a beam that runs along a grid axis the part keeps a grid value along it. This
is what puts an off-grid lens back on the line the grid cannot reach. Elsewhere the
grid still applies. With several beams through the part the first in the beam
list is used, and dragging a group of parts skips the lock.

**A mirror aims at a Component.** Its reflected light follows its saved aim,
and its orientation settles from the incoming direction and that target.
Without an aim it folds 45°; F, or Flip at the top of its inspector, flips
the side. A free Mirror keeps the
angle it was turned to by hand, but light on its back turns it half round, so
its glass faces the light. The reflected light stays as it was. Beam cubes use the same rule for their reflected
branch and also transmit light. If two aimed Components send light to the
same Mirror, the first saved Beam path chooses its incoming direction.

**A D mirror picks one beam off beside another.** It is half a 1" mirror cut
along a diameter, held from its round side, so light passes freely by its
**Straight edge**, on the left or the right seen facing the glass. It aims,
folds and flips as a Mirror does; a flip keeps the straight edge on the side
the reflected light leaves clear. It is placed by the middle of its glass, 6.35 mm from
the edge, so at a 45° fold the edge stands 4.5 mm from the light it catches,
and light 10 mm away goes by. Light too close to the edge loses the share that
falls across it, ½ erfc(√2 d/w) for a Gaussian of radius w a distance d from
the edge, and is listed as clipped. That share is dropped: the sliver
that a real D mirror sends the other way is not traced. A Monitor between the
D mirror and the next part reads the passing light before this loss.

**A dichroic mirror sorts light by wavelength.** Light on one side of its
**Cutoff** (600 nm by default) passes straight through and the rest reflects;
**Optical rule** says which. The edge is ideal, with nothing lost or divided.
It aims, folds and flips as a Mirror does, and takes its incoming direction from
light it reflects, so two lasers can be joined on one line by aiming it along the
light it passes. Each laser's wavelength is under **Beam** in its inspector.

**A delay line adds its path.** A delay line is a translation stage
that stands across a beam line, as one does on a real table: two fold mirrors
at its port, on the line, send the light down the rail to a V of two mirrors
on a carriage, across and back, and it leaves along the line it came in on.
It is placed by its port, and its rail runs off to one side of the line, as
long as the carriage's farthest setting (about 12 cm as it comes). Its
inspector sets the minimum delay (the path the light gains with the stage at
0, like a laser's built-in path, and not drawn; 50 mm by default), the travel
(50 mm by default, up to 2000 mm), and the position, how far the stage has
travelled, typed or on a slider; the carriage slides to match. Under them it
says how much the delay line adds to the path, the minimum delay plus twice
the position. The carriage
carries a knurled thumbscrew on each side; with the delay line selected, the
one facing you wears a bubble like the rotation handle's, ◀▶ along the rail,
and dragging it slides the stage in 1 mm steps, its travel shown above it,
one undo step per drag. A
beam through it (a stop in the middle) is drawn to the port and away from it,
and gains the minimum delay plus twice the position each time it passes,
which its inspector names ("Includes … mm in delay lines"). A beam that only
starts or ends at it gains nothing. In traced mode it turns itself across the
line from the Component before it, keeping its rail on the side it already
faces, so turning it round by hand moves the rail to the other side; light
that misses its 25.4 mm port is blocked by the stage. The old drawn-mode
fallback still settles its rail perpendicular to the saved Beam path.

**A translation stage is a fixed mount.** The standalone translation stage in
Other starts with an XY drawing. Its inspector's X, Y and Z boxes choose which
plates and thumbscrews appear: X and Y are the two directions across the table,
Z stands upright, and at least one axis stays on. The choice is visual: the stage
has no travel or carriage control and adds nothing to a beam's path. Place the
stage, then select it and one compatible optic together and press **Mount** in
their inspector, or choose the stage under **Mount on stage** in the optic's own
inspector. The optic moves over the stage, keeps its height and yaw,
and uses the stage instead of its own post or built-in stage. One stage carries
one optic. Moving the stage or the optic moves the pair; turning the stage
turns the optic with it, while the optic can still turn on its own. The stage's
inspector names its mounted part and offers Select and Detach; deleting the
stage leaves the optic where it stood. Attachments are saved in the setup as
the optic's `mountStage` id; the hardware axes are its `stageAxes`.

**Light inside a part.** A cavity's mode and a delay line's internal beam
(a faint glow from its fold mirrors down to the carriage and back,
which follows the carriage) are drawn in the same red by default. Each part's inspector can
hide that light or give it another colour, on screen and in a PNG; both are
saved with the setup (`lightColor`, `lightHidden`). The light is a drawing
only: it is not a beam and adds nothing to any path.

**A Periscope is one part.** The Periscope, under Steering, is an RS99-style
assembly: one upright post, a fixed 45° lower clamp and a top clamp that turns
in yaw only, with a 1" mirror in each (ADR 0003). Its height is its lower
mirror's, where the light comes in; its post turns to face the Component
before it unless it is Free. Under **Periscope** in its inspector, **Rise**
(a slider and a field, −300 to +300 mm, 100 by default, at least 40 mm either
way) puts the top mirror above it, or below for a negative rise; there is no
drag handle for it. The light always leaves the top mirror level. **Turn**
says which way: 0 is straight on, positive turns left as seen from above, and
F steps 0 → 90° left → 90° right. Under **Reflection**, **Aim reflected light
at** turns the top mirror toward a Component instead, and Turn greys out while
it is set. A target at another height is missed; the inspector then says, for
example, "Target is 12 mm below the output" and offers **Match height**, which
sets the rise to fit. Whenever the light doesn't leave straight on, a note says
the polarisation turns with it ("Turning 90° rotates the polarisation 90°"),
which the trace works out from the two reflections. The leg between the
mirrors is drawn and counts in Path length; light that comes in at the top
mirror goes down and out the same way. Saved from setup version 27 as
`riseMm`, `turnDeg`, `aim` and `free`.

Two ordinary Mirrors at the same x and z, the lower aimed at the upper and the
upper at the next stop, still make a periscope, and setups that use them keep
them. Older Setup files convert the linked pair from before version 19 into
two such Mirrors, keeping their ids, heights, labels, groups and Beams.

**A detector turns by hand.** A photodiode, camera, spectrometer or
single-photon detector keeps the orientation it is given; turn its face to the
arriving light. Only the old drawn-mode fallback turns a detector that is a
Beam's last stop to the stop before it, with its yaw read-only.

**Mount colour marks the beam line.** Any part held in a mount (mirror, beam
cube, dichroic mirror, waveplate, polarizer, filter, iris, fiber collimator, periscope) can have its mount tinted; the
convention is that the tint matches the beam it serves, so a crowded table can
still be read at a glance. This is a user-facing convention, not a design-system
colour — see `DESIGN.md` on keeping the section wayfinding colours out of it.

**Real hardware where it can be seen, schematic where it can't.** Mounts
follow the lab's own catalogues: LIOP-TEC for most parts (a mirror's mount is
drawn from the lab's own LIOP-TEC kinematic mount), Radiant Dyes for the
rotation mount a waveplate drops into.
Everything on a post stands on one kind of post, a 1-inch pedestal pillar;
a lens stands on a slim rod instead, because a holder would hide the glass.
An objective and a sample stand on translation stages instead, as they do on
the bench: one generic stage drawing, a black stack of plates with a silver
micrometer for each axis. An objective's plate is on a post on an XY stage
(two micrometers, on perpendicular sides), hidden with the posts. A sample
is held on an XYZ stage, picked per sample in the inspector rather than by
the Posts toggle: **Below** (the default: a clip on a post on the stage, with
a third plate and a micrometer standing upright), **Side** (an XY block on
the table beside it, an angle bracket with a Z slide and an upright
micrometer, and an arm across to a clip on the slab's edge; it stands across
the beam from the sample, so it never blocks the light, on its left or
right) or **None** (floating). Below the height a stage needs, an objective
falls back to a pillar and a sample floats. A stage's plates are the theme's
own (near-black anodised by day, a dark grey at night so the block doesn't
sink into the backdrop, with light seams between plates in both) unless the
part has a **Stage colour**, set under **Appearance** alongside mount colour
and reset to the theme's from there; the micrometers stay silver.
Parts too small to see at true scale (the sample slab, the Paul trap, a
particle) are drawn larger than life.
Parts whose hardware hides what they do are drawn the way lab diagrams draw
them instead: a photodiode is a coloured dome behind a face with a small
silicon chip set into a cup, a fiber off the dome's tip; an AOM or EOM is its
bare crystal, with the transducer or electrodes that drive it. A single-photon
detector is a black module on a post, with a fiber connector on its face and
SMA outputs at the back; note SPCM or SNSPD in its label. A time tagger is
a dark bench-top box on the table with a row of SMA inputs across its front.
**An AOM diffracts.** Light through an AOM leaves as a straight order and a
first order, set by the inspector's **Efficiency** (the share diffracted, 80 %
by default) and **Order angle** (10° by default, drawn far wider than a real
crystal's so the orders part within a bench). The transducer is on the AOM's
+z side, so sound runs toward -z and the first order leaves that way: the
plane of diffraction lies flat on the table, and rolling the AOM 90° puts it
upright. A beam sent back along the first order is diffracted again and leaves
along the original input, so a double pass is built from ordinary parts: a lens
a focal length past the AOM, then a mirror, then a cube to pick the return off.
With a quarter-wave plate between the AOM and the mirror, its fast axis at 45°,
the light comes back with its polarization turned by 90°, so a polarizing cube
sends all of it out of its other port.

**A nonlinear crystal doubles the light's frequency.** Its **Doubling
efficiency** (10 % by default) is the share converted of light polarized along
its **Doubling axis**, level by default as a new laser's light is; off it by
θ the share falls as cos⁴ θ (type I phase matching). The doubled light leaves on
the same line at half the wavelength, polarized across the axis, √2 narrower and
with the same Rayleigh range. The rest goes on at the laser's wavelength, so the two
are separate Beams over one path: the doubled one saves `harmonic: 2`, and is
drawn in the crystal's **Doubled light** colour. The share is set by hand and
does not follow the power or the focus, and there is no walk-off.

A Faraday isolator is a black housing with a barrel each end along the beam,
a white arrow on top for the way light is let through (+x), and its
rejection port on its +z side; draw the rejected light as its own beam from it.
Anything the
builder has no model for is a generic block, sized, coloured and labelled by
hand. A lens's bulge
is exaggerated so it can be seen, but still shrinks smoothly with focal
length, so f = 50 and f = 500 never look alike.

**A particle lives in a host.** Dropped on a Paul trap or a cavity, a particle
snaps to its centre and moves with it; dragged or nudged clear, it lets go.
The cavity's glowing mode is part of the cavity, not a beam: it counts toward
no path length.

**Connections are not beams.** A fibre or a cable joins two components: a
fibre coupler to a single-photon detector, a detector's coax to a time
tagger. It is drawn as a tube that leaves one part, drops to the table, lies
on it in a loose bend, and rises into the other, with no arrows and no glow,
so it never reads as light in free space. Any two different components can be
connected, including ones without a modelled physical connector. Where there
is no known jack or stub, the tube leaves from the component's side facing the
other end. A fibre at a fibre collimator, and
any connection at a photodiode (fibre or coax: its one jack is on the back of
the head), takes the place of the yellow stub the part draws: it leaves from
the same connector along the same curve, curling to whichever side the other
end is on, so it never leaves the head at a sharp angle. A cable plugs into
an instrument's back, where its signal or power is: a camera's or a
spectrometer's back face, a single-photon detector's SMA outputs, a laser's
back, a delay line's drive knob, the SMA on an AOM's +z side or on top of an EOM (it rises
out of it and bends over), or the time tagger's front-panel input nearest
the other end. A fibre plugs into a spectrometer's or a single-photon
detector's fibre port. It leaves straight out of the connector before it
droops to the table. Drag the tube, or the middle handle shown when selected,
to move its table route around components while both ends stay attached.
A moved route follows the table's x and z directions, with straight runs
joined by gently rounded right-angle corners.
**Reset route** in its inspector restores the automatic bend. Moving a route
is one undo step, and the route is saved with the setup from version 25.
The route follows its endpoints when the setup is moved or turned.
A connection has its own colour and an optional label.
Its length, in metres, is optional too, and it is the only length it has: the
drawn route is not measured. With a length, the inspector shows the delay:
L·n/c along a fibre (n defaults to 1.468, a silica fibre) and L/(VF·c) along
a cable (VF defaults to 0.66, solid-PE coax). With none, no delay is shown. A
connection counts toward no path length, and no mirror or detector takes its
angle from one. Setups from before version 3 open with no connections.

**Static, client-side only.** Like everything else on the site, the builder runs
entirely in the browser. Scenes autosave to `localStorage` and export as JSON;
the view exports as a PNG for a lab log.

**A repeat visit opens from the device.** The first visit saves the Tabletop's
page and scripts (a service worker, `public/tabletop-worker.js`, for this address
only), so later ones need no network and work offline. The saved version opens at
once and a newer one is fetched behind it: after a release, a visitor sees the old
version once. A shared link asks the network first, as its setup may use parts the
saved version doesn't know. Never delete the worker's file to retire it; its head
comment says how.

**It starts with a picture of the table.** When the page is hidden or left, it
saves a JPEG of the view the table will open with, without names, whatever the view
is then. On the next visit a script in the page's HTML shows it before React runs,
and the live table replaces it at its first frame. It is shown only if the live
table will look the same: same setup, Theme, mode and window width, and no query or
shared setup in the address. It stays in `localStorage`, beside the setup.

**The folder's Add merges; its Replace → Apply replaces.** The two stay
apart so Apply keeps meaning one thing. The JSON panel's folder picks a `.json`
setup and asks: **Replace the table** fills the box with it, for Apply;
**Add to the table** checks it as the box does (`checkSceneText`: the
same limits and migrations), and merges it into what is on the table as one
undo step (`mergeSetup` in `merge-setup.ts`), announcing what came in
("Imported 12 parts, 3 beams into Group 2"). It completes the assembly
workflow: build each experiment in its own file, Export group, then compose
them on one table. Parts land at the file's own coordinates, never
re-centred. A file's groups come in as they are; a file with none (any setup
from before groups) comes in as one group named after the file, and a part in
none of a file's groups stays ungrouped. A file's part with the id, type and
place (within 0.5 mm on each axis) of a table part *is* that part: it isn't
added again, and the table's part joins the file's groups, which is how a
mirror shared by two exported groups comes back as one mirror. Any other
clash of ids, for a part, frame, beam, connection or group, gets a fresh id,
and every reference in the file follows it (beam stops, connection ends,
group members, hosts). A beam whose stops are all such same parts, with the
same id and path as a table beam, is that beam, and so for a connection. A
file group with the id or name of a table group asks first: **Replace**
takes the table's group off (its members, except those still in another
group, and its inner beams and connections) and brings the file's in;
**Add as a copy** brings it under a new id as "<name> 2"; **Cancel** leaves
the table alone. A merge that would go over the setup limits is refused with
a notice, and the table is left as it was.

**Label size is the setup's.** Show's status strip, under the search field,
fans out a row of boxes for what is drawn besides the setup and how (see Top
centre, below). While labels are on, a Label size slider (50–200 % in 5 % steps)
shows under the Labels box. The slider scales every
component, connection and frame label whole (text, padding, corners, border
and the lift that keeps a part's label clear of the part) through one CSS
variable, `--label-scale`, on the canvas host. The beam distance numbers, the
rotation and stage bubbles and the order badges keep their size. Unlike
lighting, which is the viewer's, the size is saved with the setup as
`labelScale` (scene version 11, left out of the file at 100 %), so a PNG made
from a file shows its labels as its author saw them. A drag is one undo step;
setups from before version 11 open at 100 %.

**Labels grow with the zoom, up to 2.5×, and only for parts in view.** Zoomed in
past the fitted view, labels grow with it (`--zoom-scale`, set by `LabelZoom`),
as a name stuck on the table would, but no more than 2.5×: larger, a close-up
has no room left for its names. A part off the screen shows no name, rather
than one pinned to the screen's edge over the names of the parts still shown.

**Labels hold still while the view moves.** During a pan, pinch, orbit or part
drag each automatic label keeps its place beside its part, moved out or in with
the zoom. Once the view has been still, or nearly so, for 150 ms with no finger or button down
on the table, they are laid out again, and a label that has to move fades in at
its new spot. A label keeps the spot it has unless another covers clearly less
or has a much shorter leader, so most stay put. Fit starts afresh, so it gives
one setup the same labels each time. Saving a PNG runs a waiting layout first;
the picture has the labels the view settles on.

**Component labels keep off the parts in every Theme.** Automatic placement
first puts the closest top corner of each label on one of three horizontal
rings 20, 45 and 80 mm beyond the foot's outer radius. Round feet use their
drawn radius; a rectangular foot uses a circle enclosing its corners.
Candidates rank by collision, then by ring, nearest first, then by clearance
from the closest other Component foot. A label over a part costs as much as
one over another name, so a part is never covered while a free spot exists;
Panels cost more, and drawn and traced Beams, fibres and cables less, counted
where they actually cross a label's rectangle (a diagonal Beam's bounding box
does not). A leader running through a name costs as much as a Beam under it.
When every ring spot covers something, as on a crowded bench, the label moves
outside the screen bounds of all the parts, as a callout on a technical drawing:
along the direction away from the centre of the labelled feet, then turned
either side, so it stays on its part's side, with a leader in to the foot,
however long. Among spots that cover the same, the one whose leader crosses
fewer leaders wins, and two outside labels whose leaders still cross swap
places when that covers no more. If nothing is free anywhere, a label takes
the least collision. A beam being drawn and a route shown only while its row
is hovered do not move labels. A long name wraps at 220 px times the label
size, to at most two lines, then ends in an ellipsis; hovering it shows the
whole name. In every Theme a label is quiet type on an underline as wide as its
words, whose near end runs on to the foot as a diagonal, as on a technical
drawing. A diagonal over 70 px is drawn fainter, since it crosses other parts;
a selected or hovered part's label and line take the accent. Labels appear in PNG exports too.

**Labels can be moved independently in every Theme.** Drag a Component name to
place it freely without moving the hardware or the camera. Its arrow or leader
follows its foot, and automatic labels avoid manually placed names. These
positions stay in memory for the open Tabletop and follow camera changes;
Setup JSON, autosave and sharing do not include them. Reloading restores
automatic placement. Double-click a name to reset just that label, or focus it
and use arrow keys to nudge (Shift moves further). Escape cancels a drag or
resets a focused label.

**Groups are saved with the setup.** A group (CONTEXT.md, *Group*) is a
named set of components and frames, such as one experiment's parts when a
table holds several, kept in the setup's top-level `groups` (scene version
12; older setups open with none): an id unique across the whole setup, a
name, a colour, `hidden` only when hidden, `faded` only when faded (never
with `hidden`), and its `members` as part and frame ids. A group's eye in its
list steps shown → faded → hidden: a part that is in a faded group and in no
fully shown one draws at 18 % opacity, casting no shadow, and its label
fades; a frame takes the hidden frame's ghost look; a beam whose every shown
stop is faded draws faint too. Fading, like hiding, changes only the drawing. A part may be in several groups, as a mirror two experiments share
is; groups don't nest, and beams and connections are never members. What is
drawn follows from them (`groups.ts`): a component is shown when it is in no
group or any of its groups is shown; a frame when it isn't hidden itself and,
by the same rule, by its groups; a beam, whole and untrimmed, when it isn't
hidden itself and any of its stops is shown; a connection when either end is.
Like a hidden beam, hiding changes only the drawing: hidden parts still count
in path lengths without changing Component orientation, and they can't be
clicked, box-selected or picked by `⌘A`. A PNG leaves them out. Deleting a
group ungroups its members, which stay on the table; deleting a part or frame
takes it out of every group, and a group it empties stays until it is deleted.
A copy joins its source's groups. Export group (`groupSubset`) writes a group as a setup of its
own without re-centring or re-IDing anything, so bringing it back in can line
it up with what is on the table. Parsing drops member ids that name nothing, and duplicates,
and keeps at most 100 groups. In code the multi-selection editor
(`group-edits.ts`, `GroupInspector`) is not a Group, and the parts panel's
headings are `PART_CATEGORIES`.

**Setup JSON is a text panel.** QUOP ▾ → .json opens it in the parts
panel's place, below the top-left islands, with the setup as it stands in an
editable box. Apply is its one text button; after it, icon buttons **Copy** it
out, **Paste** one over it, **save** the table as a `.json` (the floppy), or
**open** a `.json` (the folder: Replace fills the box, Add merges, see
above). Nothing reaches the table until **Apply**, which replaces it
as one undo step. The text is checked as it changes (`scene-text.ts`), and
Apply only takes text that passes: at most 1 MB, valid JSON (an error names
its line and column), one object with a `components` list, at most 500 parts,
200 beams, 500 connections, 100 frames and 100 groups. `parseScene` then keeps only what it
can read, and the panel says how many entries it will leave out. Text in a
setup is only ever data: colours must be a hex, `rgb()`/`hsl()` or a colour
name (anything else, such as a `url(…)`, falls back to the default, so a file
can't make the page fetch from elsewhere), and labels lose control characters
and are cut at 120 characters.

## Interaction model

The builder is a full-window workspace: the site nav steps aside and the canvas
fills the viewport. A few small islands float over its edges, and nothing else
is on screen until it is needed:

At rest there are eleven controls and nothing else: the QUOP mark, the +, undo
and redo, the search field, Share, the ?, the camera and the three slots of the
panel rail, with Show's faint status strip under the search field. The day/night switch sits in the status bar, left of the theme menu. Related controls are grouped behind one
button each, in the spirit of a game's minimal HUD.

**One menu idiom: boxes.** Every menu is made of the toolbars' own parts: square
buttons, each in its own island (`builderIsland`), 0.6 rem apart as the top
right's islands are, each name floating beside its box with no plate, over the
table (a scrim, a soft oval of the page colour fading to nothing, and a 1 px outline keep it legible on any part). A box
that is on stays lit from behind, as a rail slot whose list shows. The corner menus
(`corner-fan.tsx`, `CornerFan` and `FanBoxes`) are columns that unfold from
their trigger along the workspace's edge, the boxes sliding out one behind
another: down from QUOP, Share and the ?, up from
the camera, names on the side towards the table. A column is a `menu` with a
roving tab stop: Up/Down walk it (Down walks away from a top trigger; from
the bottom corner Up does), Home/End jump to its ends, Enter or Space runs a box, and Esc or
Tab closes it and puts the focus back on its trigger. Picking a box closes it,
and so does a pointer-down outside. One corner menu is open at a time. Only
the keys a menu uses are kept from the table; ⌘Z and the rest still reach it.
Keyboard shortcuts to open the menus are issue #347.

- **Top left**: the QUOP mark (the wordmark and a ▾) is the file menu, as a
  logo menu is. Its column: **Home** (the site, through the router so the base
  path holds), **.json** (the Setup JSON panel, which saves, opens and
  imports), **.png** (export the view), **Example** (load the example) and
  **Clear** (empty the table; tinted orange). The **+** beside it, on the
  same row, opens the parts panel, the one tray everything is added from. QUOP's
  column drops straight down under its button, as Share's and the ?'s
  do at the top right, so it doesn't cover what is beside it. While
  adding is live (the parts panel is open, or a beam, frame or cable is being
  drawn) the + is lit, and pressing it again stops it. Right of the + is one
  island holding **undo** and **redo** (⌘Z, ⇧⌘Z), each disabled while there is
  nothing to undo or redo.
- **Left**: the parts panel, shown from the +: **Beam**, **Frame** and **Cable** under **Draw** (Beam and Cable
  need two parts), then every part with its picture and name, grouped as a bench
  walk-through with a line between the groups. The search box and the choice of
  gallery or list are on top. It stays open while placing, so a run of parts goes down
  without reopening it. A touch screen has a list of parts of its own in place of
  this panel, a phone's shelf or a tablet's tray, described under the keys below.
  Tapping a part there adds it at once, since there is no hover to preview a tap: it
  lands at the table point under the middle of the free part of the view, snapped to
  the grid and stepped along +X until it is clear of any part already there, and is
  selected, so it drags like any part. On a tablet a small island with **Place** (✓) and
  **Cancel** (✗), each 44 px, floats above it, and steps aside while the part is dragged;
  a phone has the two in its bar. **Place** keeps the
  part and deselects it. **Cancel** deletes it, and Undo brings it back. Anything
  else keeps the part too: a tap on empty table, selecting another part, opening
  the parts again, or another mode starting. The JSON panel
  and the setup brief open in the same spot, so opening one
  closes the others.
- **Top centre**: the search field, alone: a button with the magnifier and the
  shortcut (⌘K on a Mac, Ctrl K elsewhere), named Search on hover. It opens the search box (see above). Under it sits Show's status
  strip: the icons of Show's toggles at 13 px in Show's order, full ink while
  on and grey and slashed while off, so what Show holds is visible at rest. The
  strip is one button, Show's only trigger, named for what is on ("Show: Grid
  holes on · Labels on · …"). Pressing it, or Enter or Space on it, fans out
  Show's row under the search field (`show-boxes.tsx`), and the strip steps
  aside while the row is open: a `toolbar` of boxes for what is drawn on the
  table and how: **Grid** (the holes), **Labels**, **Posts**, **Lengths**
  (between Components reached by traced light), then a wider gap,
  **Lighting**, **Shadows** and **Simple** (light graphics). Toggles are
  `aria-pressed`, and an off one wears a `/` slash. One slider shows at a time
  under its box: Label size while labels are on, or brightness while Lighting
  is pressed. Left/Right walk the row, Esc closes a popped slider and then the
  row, and puts the focus back on the strip. On a phone the row wraps into
  two, four boxes over three. While placing, drawing, connecting or grouping,
  a mode badge takes the strip's place, carrying that mode's key hints; the
  strip comes back when the mode ends, and a mode starting closes Show. On a
  phone it wraps, between the edges.
  Select has no button: it is the resting state, and Esc returns to it.
  Below 760 px the search field is the magnifier alone. On a 375 px phone the
  top row (QUOP, the +, undo/redo, Share, the ?) leaves no room even for the
  magnifier between undo/redo and Share, so the magnifier, with the strip
  under it, drops to a row of its own under the top row, still centred.
- **Top right**: Share (see *Sharing*), and right of it the ? (help). There
  is no magnifier here: search is the field at the top centre. The ?'s
  column: **Guide** (the coach marks), **Keys** (the cheat sheet) and **AI
  brief** (the setup brief).
- **Right**: the inspector, below the ?, shown only while something is
  selected: a component, several components, a beam, or a beam being drawn.
  For several it reads "N parts selected", with rotate, duplicate and delete,
  a height while they all stand at one (and none sits in a host), and a mount
  colour for those held in a mount. It closes when nothing is selected.
  Component inspectors group X/Z and Height/Rotation under **Placement**,
  then show relevant sections such as **Beam**, **Periscope**, **Reflection**,
  **Optics**, **Delay**, **Dimensions** and **Mounting**. A Periscope has no
  **3D orientation** section: its post stays upright. Small headings and thin dividers
  separate sections. Station uses muted signal blue and Space uses muted amber
  for open section headings; collapsed headings stay grey until hovered,
  focused or opened.
  **Appearance**, **3D orientation** (Pitch/Roll) and
  **Live light** start collapsed; waveplate and polarizer axes stay under Optics.
  Beam inspectors group **Route**, **Measurements** and Appearance;
  Connections group **Connection**, Delay and Appearance; Frames group
  **Size** and Appearance. Groups stay last.
- **Bottom left**: the *panel rail*, an island with three slots that are
  always there: **Light**, **Frames** and **Groups**, each with its count in
  small mono type in its corner (`panel-rail.tsx`, `rail-slots.ts`). A slot
  with items shows or hides its list, which stacks up from the rail like a
  window over a taskbar; a slot whose list is minimised brings it back. A
  shown list's slot stays lit. An empty slot creates
  instead: it shows a small + for its count, sits dimmed until pointed at,
  and its tooltip names the action. Beams starts beam mode (two parts or
  more), Frames starts drawing a frame, and Groups starts *group mode*:
  ⌘ click or ⌘ drag picks parts, and Enter (or the slot again) groups them if
  two or more are picked, else just stops; Esc cancels. Pressed again while
  its mode is live, a slot stops it, and the slot is lit in the accent while
  it is. Starting any other mode ends group mode (`group-mode.ts`).

  The Light box is described under **The Light panel** above. Selecting a
  Component shows live power and polarization under **Live light** in its
  Inspector.

  The lists scroll once there are more rows than fit. While the parts panel (or the setup brief, which
  takes its place and size) is open the lists move to sit
  beside it; on a phone, where the panel spans the width, they hide until the
  panel closes. The Frames box, when there are frames, sits under it: one row
  per frame with its colour and label, an eye to hide or show it, and a trash button.
  Its rows drag to reorder (the rows around it open a gap; on a touch screen,
  rest a finger on the row first, then drag; `Esc` cancels; a focused row also
  moves with `Alt+↑` / `Alt+↓`).
  The Groups box, when the setup has groups, sits under that: one row per
  group with its colour (click it to pick another), its name (double-click,
  or ⋯ → Rename, to edit it in place: Enter keeps it, Esc puts it back), its
  member count, an eye to hide or show it, and a ⋯ menu with Rename, Export
  group… and Delete group (which ungroups: the parts stay). Pressing a row selects the
  group's parts, hidden ones too, so the usual move, turn, copy and Delete act
  on them all (Delete then deletes the parts, unlike Delete group); a group
  of frames alone selects its first frame. Hovering a row rings its members
  on the table in the group's colour, a passing outline rather than a tint, as
  the parts' own colours belong to their beam lines. A part's inspector, a
  frame's and several parts', end with the groups they are in (colour dots
  and a name, or a count) and an Add to group menu: a row per group with its
  colour and name, ticked in the accent colour when it holds the selection (a
  dash when it holds some of it). Pressing a row puts the selection in or takes
  it out, and the menu stays open for the next; Esc, Tab or a press outside
  closes it, and the arrow keys, Home and End move through it. This is how a
  mirror gets shared by two. When several selected parts are exactly one
  group, their inspector also has a Group colour field under Mount colour,
  one undo step per pick. Every one of these is one undo step and is
  announced. Members of a hidden group draw no ghost when their row selects
  them; the selection and the inspector still show them.
- **Bottom right**: the camera, a button showing the current view's icon (iso
  cube or top). Its column: **Fit**, **Top** and **Iso**, the current view's
  box lit. Left of it, the axis gizmo. There is no readout: the
  inspector and the beams box already carry every number worth reading.
- **Quick guide**, in two sizes, both from the ? menu. **Guide** opens *coach
  marks*: the builder dims and each control on screen is ringed and tagged in
  place with what its menu or slots hold, in their own words ("Home · .json ·
  .png · example · clear", "Camera: fit · top · iso"), with the camera and
  selection keys in a card. A control under another island, or with no free
  spot for its tag, goes untagged; its tooltip still names it. Any click, Esc
  or "Got it" closes them, and focus returns to the ?. **Keys** opens the
  *cheat sheet*: a strip under the search field of one-line how-tos in four groups
  (build, edit, lists and panels, camera), covering frames, group mode,
  dragging beam and stop rows, `Alt+↑` / `Alt+↓`, the snap back onto a beam
  line and `⌥0`. It doesn't block the table, so it can stay open while you
  work; its close button, Esc inside it, or Keys again closes it, and the
  coach marks' card can open it. Guide closes it, so only one size is up at a
  time. Below 1350 px wide it folds to two columns. A control the coach marks
  tag carries `data-guide` with its key in `TAGS` (`builder-guide.tsx`); the
  cheat sheet's lines are `SHEET` there. A control that moves or changes is
  updated in both.

**Panels move; toolbars stay.** The seven panels (Parts, Inspector, Beams,
Frames, Groups, the setup brief and Setup JSON) each have a title bar. The
Inspector, Parts, brief and JSON panels have a grip, the panel's name (the
Inspector's is only read out, as its head names the part right below), a
maximise button and, for the panels that close, a close button; they have no
minimise, since each closes instead (the Inspector when nothing is
selected). The three lists have no window chrome: their muted name and one
small minimise, and the whole bar drags. A minimised list leaves the table
until its slot on the panel rail brings it back where it was, in front; where
panels stay put, the slot hides and shows the list instead. A panel that
can't minimise or maximise is put back if an older visit saved it so.
Double-clicking a list's bar minimises it; another panel's maximises it.
Maximise fills the workspace below the toolbars, and a maximised panel can't
be dragged. Minimise and maximise each undo the other, and the same button
restores. A panel's right edge, bottom edge and bottom-right
corner resize it, down to 180 × 90 px and no further than the workspace's
right and bottom edges (not while minimised or maximised). Until it is
resized, a moved panel's height follows its content, up to its own cap and
the workspace's bottom; once resized it keeps its size. Whatever its size,
the panel's box clips and its contents scroll inside it, so its border stays
whole. This browser remembers the arrangement (each panel's place and size,
and whether it is minimised, maximised or resized) in `localStorage` under
`quop-builder-panels:v1`, and brings it back when the Tabletop opens, pulled
back in reach if the window is now smaller. Missing, unreadable or
other-version data opens default panels, quietly; Reset panels forgets it.
Like the graphics quality, it is the viewer's: it never reaches the setup
file, the JSON panel or the brief (`panel-memory.ts`). The bar replaces the panel's own heading, and the panel is still
labelled by it. Dragging the bar with the left button moves the panel
anywhere in the workspace; until then it sits where it always has. The panel
last pressed comes to the front, and every panel sits in one layer under the
toolbars (the QUOP mark, the +, undo/redo, the search field, the ?, the camera and the rail),
so it never covers one. While dragged, its
edges snap, gently and with no guide lines, to the workspace's edges 12 px in
and to the other panels' edges: lined up with one, or 8 px beside, above or
below it. An edge snaps within 10 px, to the nearest target, each axis on its
own. A moved panel
keeps at least 90 px of its bar inside the workspace sideways, and all of it
top to bottom, and slides back in when the window shrinks. Positions and
sizes are whole pixels, so borders stay crisp at odd window sizes. `⌥0`
(`Alt+0`) resets the panels, every one back where it starts, open; Keys lists
it. Under 900 px wide, or with a coarse pointer, panels have no title bar
and stay put. The geometry is `panel-geometry.ts`, the arrangement
`panel-store.ts`, the drag `use-panel-drag.ts` and the bar `panel-frame.tsx`.

| Action | How |
| --- | --- |
| Add a part | ＋ at the top left, pick it in the panel (or search, then `Enter`), click the table |
| Move | Drag it (snaps to 25 mm; hold Shift for 5 mm), or type x/z, or arrow keys |
| Select several | `Ctrl`/`⌘` + click a part to add or remove it, `Ctrl`/`⌘` + drag a box around them (add `Shift` to add to the selection), or `⌘A` for every part. A plain click on one of them picks it alone. On a touch screen there is no `⌘`: hold a finger on bare table until the ring shows, then drag a box (it replaces the selection), or press **Select** in the folded inspector's head and tap parts to add or take them out (see below) |
| Move several | Drag any selected part: it snaps to the grid and the rest keep their spacing from it. Arrow keys nudge them all. One undo step either way. A particle moves with its host when both are selected; selected without its host, it lets go |
| Raise / lower | Type a height in the inspector |
| Type a number | Any number field in the inspector: Enter or leaving the field applies it (clicking another part counts, and the edit stays with the part you typed it on), Esc drops what you typed, and text that isn't a number (an empty field, a lone `-`) puts the old value back. The arrows step it at once |
| Rotate | `R` / `Shift R`, the rotate buttons, or type a yaw in **Rotation** under **Placement**. An aimed Mirror or Beam cube settles its orientation from incoming light and its target, and a Delay line stands across its line; free optics and detectors keep their hand-set orientation. Several parts turn 15° about their centre |
| Slide a delay line's stage | Select it and drag the bubble on its carriage's thumbscrew along the rail, or set **Carriage position** under **Delay** in its inspector |
| Mount an optic on a translation stage | Place the stage from Other, select it and one compatible optic with Ctrl/⌘ click, then press Mount in their inspector; the optic's Mount on stage menu also works |
| Duplicate / delete | `D` / `Delete`, or the inspector's buttons. Several parts are copied with the beams that run only between them, and the copies become the selection |
| Copy, cut, paste | `⌘C`, `⌘X`, `⌘V` (`Ctrl` on Windows and Linux), or the browser's Edit menu. What is copied is a setup, as `Save` writes it: the picked parts and frames, and the beams and fibres that run only between them. It pastes into another tab or the JSON panel too. A paste adds loose copies one grid step down and right of the originals, a second one step further, and picks them; it is one undo step. Text that isn't a setup is refused with a note. Nothing picked leaves the browser's own copy alone, and so does a field with focus (`keymap.ts` says why these are events, not keys) |
| Vim keys | The status bar's **Keys** menu (a keyboard icon, or "Keys: Vim" in words while Vim is on) picks Normal or Vim, remembered by the browser; `?keys=vim` or `?keys=default` on the address picks it for that visit and is remembered too. In Vim, `h j k l` nudge like the arrows and `H J K L` do it in fine steps; a number before one repeats it (`3j`, up to 99). `yy` copies, `p` pastes the last copy, `dd` cuts, `x` deletes, `u` undoes and `Ctrl R` redoes, `V` selects all parts and `gg` fits the view. `R` and `Esc` are as before. `D` doesn't duplicate, since in Vim it waits for a second `d`: `yy` then `p` does it. A half-typed `yy`, `dd`, `gg` or count is forgotten after a second or on `Esc`. The Keys cheat sheet shows the set in use. The bindings are the table in `keymap.ts`, so a key is added there |
| Draw a beam | + at the top left, then Beam, or the empty Beams slot on the rail; click parts in order, `Enter`. The + (or the slot) pressed again stops |
| Inspect traced light | Click it on the table to select its branch; hover a laser to sketch all of its paths |
| Show traced distances | Show → Lengths labels every unique span between Components reached by light |
| Select a beam | Click its row in the beams box, bottom left |
| Reorder or delete a beam | Drag its row in the beams box to a new place (or focus it and press `Alt+↑` / `Alt+↓`), or use the trash button on the row. Undo brings a deleted beam back in its place |
| Hide or show a beam | The eye button on its row in the beams box. A hidden branch and any hand-drawn path are absent from the view and export; its row stays, dimmed. Hiding does not alter the light's route or Component orientation. Selecting a hidden hand-drawn path shows a faint glow on screen for editing. One undo step |
| Add, move or edit a frame | +, then Frame, or the empty Frames slot on the rail, draws one (pressed again, it stops): drag for a rectangle, or click corners (each side snaps to x or z and the grid, `⇧` for fine steps) and double-click, click the first corner or press `Enter` to close it; `⌫` removes the last corner, `Esc` cancels; the finished frame is selected, one undo step. Drag an unselected frame's edge to select and move it whole (`⇧` for fine steps). On a selected frame, drag a side in or out or drag a corner handle to reshape it (stops at the last valid outline, one undo step per drag); `Alt`-drag or the arrow keys move it whole, `Delete` removes it. Label, colour and Fill are in its inspector, and a rectangle's width and depth (any other shape shows its overall size); Fill off draws the outline alone, on screen and in the PNG, as one undo step |
| Hide, show, reorder or delete a frame | The eye and trash buttons on its row in the Frames box; drag the row to a new place (or focus it and press `Alt+↑` / `Alt+↓`). A hidden frame isn't drawn or exported; its row stays, dimmed. One undo step |
| Edit a beam's path | Select it; in its stop list, drag a stop's row to a new place (the rows open a gap where it will land; `Esc` cancels; a focused row also moves with `Alt+↑` / `Alt+↓`), or remove it (a beam keeps 2 stops). A drop or move that would put the same part twice in a row is refused, and says why. **Add stops**, then click parts to add them to the end in click order (a part already on the beam comes back as a revisit; the last stop can't follow itself); `Enter` / `Esc` to finish |
| Connect two parts | +, then Cable; pick Fibre or Cable, click the part it leaves from, then the part it goes to |
| Select or move a connection | Click its tube on the table; drag the tube or its selected middle handle to move the route. Reset route in the inspector restores its automatic bend. In its inspector an empty length means unknown, so clearing the field removes the length and the delay |
| Group parts | Select them and press **Group** in their inspector or `⌘G` (`Ctrl G`), or with no parts selected, `⌘G` on a selected frame; or, with no groups yet, the empty Groups slot on the rail starts group mode: ⌘ click or ⌘ drag to pick, `Enter` to group, `Esc` to cancel. Either way, a "Group n" row appears in the Groups box with its name ready to type. One undo step |
| Select, hide or ungroup a group | Its row in the Groups box: press it to select its parts, the eye to hide or show it (a part in two groups stays drawn until both are hidden; a beam until all its stops are), ⋯ → Delete group, or **Ungroup** in the inspector while its parts are selected, to ungroup. Hover the row to see its members ringed on the table |
| Save a group as its own file | ⋯ → Export group… on its row downloads `<name>.json`, a setup of its own: its parts and frames, every beam whose every stop is in it and every connection with both ends in it, the group itself (shown, even if hidden on the table) and the setup's label size, all at the same positions and ids. A beam or connection through a part outside the group is left out, and the status line names it and the parts outside; add those parts to the group to keep it. A particle whose trap is outside is saved loose where it stands, and named too |
| Share a part between groups | Add to group in its inspector, then press each group's row (several parts at once work too) |
| Undo / redo | `⌘Z` / `⇧⌘Z` |
| Move a panel | Drag its title bar. `⌥0` puts them all back |
| Minimise a list | Its bar's minimise button, double-click its bar, or its slot on the panel rail; the slot brings it back |
| Have an AI write a setup | ? → AI brief, top right: **Copy** the setup brief (or **Download .md**), paste it into an AI assistant with a description of the experiment, open the `.json` file it gives you with the JSON panel's folder (Replace), or paste its JSON into the panel |
| Cancel anything | `Esc` (stops placing, then closes the parts panel, then cancels a beam, a frame or a connection, then leaves Add stops, then leaves group mode, then deselects) |

Shortcuts live in button tooltips and in the mode badge; the cheat sheet
gathers the ones worth learning, and stays shut until asked for.

**A touch screen names no keys** (`use-key-hints.ts`). There the cheat sheet and the F on the
inspector's Flip button are left out. A key pressed outside a text field means a keyboard is attached: until
the page is reloaded, a tablet's QUOP menu then has the Keys choice and the cheat sheet.

**A phone has controls of its own** (`phone-hud.tsx`), over the same table and the same
setup file. A phone is a touch screen up to 640 px wide, or up to 500 px high on its side
(`use-controls-layout.ts`); a narrow window with a mouse keeps the computer's controls. **QUOP**
and **Share** stand in the top corners, and everything else is one bar at the foot of the
screen, whichever way the phone is held. The bar is one thing at a time:

- *At rest*: **Undo**, **Redo**, **Add**, **Light** and **View**. Light carries a count while
  there are checks.
- *Something selected*: its name and position, **Select more**, **Edit** and close, over
  **Turn** (+15°), **Flip** (a Mirror, Beam cube or Periscope), **Nudge**, **Copy** and
  **Delete**. Nudge has an arrow for each way along X and Z, pointing where that step goes
  in the view as it is turned, in 25 mm or 5 mm steps. Edit opens the inspector's fields.
  While parts are selected, the first three Monitors' readouts stand over the bar and follow
  every move. Show → Monitors hides them.
- *Add*: a tab for each category over a row of tiles, each with a picture of its part in 3D. The
  pictures are the computer's (`part-thumbnails.tsx`), made on the device one by one, the open
  tab's first; a drawn icon stands in until each is ready. A tap adds the part mid-view, and the
  bar holds **Cancel**, Turn, Flip and **Place** until one is pressed. A tile pulled up off the
  shelf follows the finger, 40 px above it, and is placed where it is let go.
- *Light*: a switch for each laser, each Monitor's readout, each detector's path length, and
  the checks. *View*: Fit, From above, and everything Show holds on a computer.
- *Drawing*: what is drawn so far, over **Cancel**, **Back** (the last stop or corner) and
  **Done**. A cable ends at its second tap, so it has **Fibre** and **Cable** to choose from
  instead. A part is picked when the finger lifts, so a swipe or pinch that starts on one moves
  the view. A frame also closes with a tap within 24 px of its first corner.
- *Aiming or grouping*: what to tap, and the button that ends it.

**Two fingers move the view as on a map.** A pinch zooms, a slide pans, a twist turns
(`twist-gesture.ts`), and two fingers side by side sliding up or down together tilt
(`tilt-gesture.ts`): up lowers the view to the table's side, down raises it to straight above. It
tilts about the middle of the screen. The first 10 to 30 px decide which it is, until a finger
lifts. Two fingers one above the other pan up and down instead.

QUOP's menu holds the rest: search, drawing a beam, frame or cable, grouping, the lists of
frames and groups, the setup file, the picture, the look, the guide and the AI brief. When the
bar grows over the selected part, the view slides just far enough to show it. On its side the
bar is one row, 52 px high, with each name beside its icon, and the sheets have two columns.
The Keys menu, key hints, status bar and axes are left out.

At rest and with something selected the bar has no plate: each button is a square of glass of its
own (`glass.css`), and the table shows between them. Part names keep clear of the squares. The
sheets keep a solid plate. Held upright, the bar at rest has a hint over it, *Turn your
phone for a wider table* (`use-turn-hint.ts`). Its ✕, or turning the phone once, ends it for
good. It is a hint and not a button because Safari on an iPhone lets no page turn the screen.

**A tablet has controls of its own** too (`tablet-hud.tsx`): any touch screen larger than a
phone. At rest only a row along the top is there, and the rest opens at the left and right edges:

- *Along the top*: at the left the QUOP menu, as on a phone, **Add** (a +), **Undo** and **Redo**;
  at the right **Light**, **View**, **Fit** and **Share**.
- *The parts tray* opens at the left from the +: every part in one list, three to a row, with a
  divider between categories. A tap adds the part mid-view. A tile pulled off to the right follows
  the finger, 40 px above it, and is placed where it is let go. A swipe up or down scrolls the
  tray. It closes once a part is added, on **Done** or a tap on bare table, and when something is
  selected.
- *The panel* at the right holds one thing at a time. With something selected it has
  **Select more** and close, then **Left** and **Right** (15°), **Flip**, **Copy** and **Delete**,
  the Nudge arrows with their 25 mm and 5 mm steps, and the inspector's fields. With nothing
  selected it is closed, until **Light** or **View** opens it with what the phone's sheets hold.
  While parts are selected, the first three Monitors' readouts stand at the foot of the table, as
  over the phone's bar.
- *At the foot of the table*, while drawing, aiming or grouping: what the phone's bar shows then.
  Undo and Redo wait until a drawing ends; Back takes back its last tap.

When the panel opens over the selected part, the view slides just far enough to show it. The
buttons are squares of glass, like the phone's; the tray and the panel, which hold words to read,
are solid. The panel's width is in `tablet-sizes.ts`, for the camera and the CSS alike. The status bar,
the axes, the panel rail and the search field are left out; their contents are in the menu and
the panel.

In a mouse's window narrower than 640 px the inspector is a sheet over the lower table. It opens
folded to its head, with turn and Flip buttons, and the grip above unfolds it to its fields.
Starting a drag folds it again.

**Every part has a hitbox wider than its drawing** (`part-reach.ts`): 24 px round it for a
finger, 10 px for a mouse, since a periscope's post is about 8 px wide on a phone. Where two
overlap, the nearer part gets the press. A press on a part's name, or on a beam where it runs
into a part, is a press on the part too; a finger on a beam reaches 12 px for a part. Only a
finished click or tap counts, so a swipe from beside a part still pans, except beside the
selected part, which a finger's swipe drags.

Left-drag pans the table and the wheel zooms toward the cursor; a press that
travels more than a few pixels is a pan, not a click, so panning never drops a
component by accident. Middle-drag, right-drag or Shift + left-drag on empty
table orbits, CAD-style, about the point under the cursor when the drag starts
(the part there, or else the table), so a Magic Mouse can orbit too. Shift +
drag on a part still moves it on the fine grid. Ctrl/⌘ + click adds a part to
the selection or takes it out, and Ctrl/⌘ + drag draws a box that selects
every part whose optical centre falls inside it (hold Shift too to add them);
while placing or drawing a beam, Ctrl/⌘ + drag orbits instead.

**Selecting several parts on a touch screen** has two methods, since a finger has
no `⌘` and a second finger is a pinch, a twist or a tilt of the view. *Hold, then drag a
box:* a finger that rests on bare table for 400 ms without moving shows a small
ring (and a short buzz where the device has one); dragging it then draws the box,
the view staying still, and letting go selects the parts whose optical centres are
inside, **replacing** the selection. A finger that moves before 400 ms is an
ordinary pan; a second finger, or a press that landed on a part, frame,
connection or handle, ends the hold; letting go after the hold without moving
changes nothing. *Select mode:* the phone's bar and the tablet's panel have a
**Select more** button. Pressing it starts the mode. While it is on, a tap
on a part adds it to the selection, and a tap on a selected part takes it out;
pressing and dragging a selected part still drags the whole selection. A tap on
bare table does nothing, so nothing is deselected by accident, and a held box
**adds** to the selection. The button then reads **Done**; Done or `Esc` ends the
mode, and it ends by itself if the selection becomes empty or another mode
starts. In Group mode a tap on a touch screen picks a part the same way. A
selection is not a Group: nothing in these controls calls it one.

A faint hint
in the top-right corner gives the Shift orbit. The camera is orthographic. It orbits a full turn as a
turntable (up stays up) but never dips below the table, and Iso / Top jump straight back
to the isometric or top-down view (no animation). Placing and dragging still
work from any angle: they land on the table plane.

**On a touch screen, select first, then drag.** A tap selects a part or a cable;
only then does dragging it move it. A swipe that starts on anything not selected
pans the table, so moving round the view never moves a part. A tap may roll up to
10 px. A name is dragged only while its part is selected, and otherwise lets the
finger through. A frame is still picked up by its edge at once, because dragging a
selected frame's edge reshapes it. A mouse selects and drags in one press.

**Dragging a part on a touch screen** shows its position above the finger, since
the fingertip covers the part and the grid hole or beam line it has snapped to.
From the first move that changes the part's position until the finger lifts (or a
second finger lands), a small badge reads `X 125 mm · Z −40 mm`, the snapped values
the drag applies, and `on beam line` under them while the part is locked onto the
beam line between its neighbours. In a group drag it shows the pressed part. It is
fixed to the screen, centred on the finger with its foot 64 px above it, and kept
8 px inside the window. It never takes a touch and is hidden from screen readers,
and a mouse or pen drag shows nothing.

## Visual language

The floating islands stay in the site's notebook
language: surface cards with a hairline border, lifted shadows, the
oxblood/amber ink accent, measured values in mono. Only the transient mode badge, and the coach marks
drawn in its dark and amber, borrow the instrument toolbar amber. The Guide
pill is the one filled ink button, so a newcomer finds it first. A darker, instrument-console look for the islands was tried and
rejected (see the `prototype/builder-panels` branch).

The scene itself is lit like a *2001* interior shot as a miniature (think
Hitman GO): glossy white enamel hardware and saturated enamel mounts under
overhead ring lights, on a soft studio sweep. Day is a white room; night is the
same parts in a dark void with a cool rim light. It was chosen over a PBR bench,
a technical-drawing look and a plain studio render because it reads cleanly in
print — posters, slides and paper figures are mostly white pages.

- **No table in shot.** The breadboard is still there — it is what you click
  and drag on, and it catches the key light's shadow — but it is never drawn.
  Parts are grounded by that shadow and by ambient occlusion instead.
- **Grid on demand.** With no table, the grid is a working aid, not scenery:
  it shows while the grid toggle is on, follows the view and fades with
  distance. It is the optical table's hole pattern — a steel plate with M6
  holes on the 25 mm pitch, where parts snap, a bright countersink round each
  and faint rows through them — so a beam lines up on a row of holes as it
  does on the bench. Zoomed far out, the holes give way to the plate.
- **Fit frames the parts.** Fit, a change of view and loading a scene frame the
  parts themselves, tall ones and their tags included, and the corners of every
  shown frame; an empty table frames an 800 × 600 mm board. On a phone, or a window under 640 px
  wide, the fit goes by each part's own box, not one box round them all, so a
  slanted view wastes no room on empty corners. The key light's shadows follow the layout too.
- **Enamel, not anodised metal.** Mount plates and bodies are dielectric so
  their colour stays saturated; only screws, rods and mirrors are metal.
- **Supports follow the theme.** Station keeps grey pillars, pedestals and
  risers against its sweep. Space uses thinner cylindrical posts and matte
  off-white supports in both modes, with neutral light bodies (grey by day to
  keep a silhouette on white). Space box bevels cap at 0.6 mm. Custom mount
  colours still mark Beam lines; the Inspector explains a waiting Aim without
  a circle above the component. Why: `SHADING.md`.
- **Real glass.** Optics use physical transmission — refraction, Fresnel
  edges, thickness tint — rather than alpha. One glass part won't show another
  glass part behind it; on a bench that rarely matters.
- **No outlines, no tilt-shift.** Edge lines read as ink on a render, and blur
  hides the parts you are trying to edit.

The render-style exploration that led here is kept on the
`prototype/builder-shading` branch.

## Sharing

**Share**, the icon left of the ? at the top right, sends a setup on as a link instead
of a `.json` file. Its column of boxes offers **Copy link** first (confirmed in the
status line), **Share…** where the browser has a system share sheet, **Email**
(a `mailto:` with the link in its body) and **Download .json**.

The link is the page's address with the whole setup in its hash:
`/builder/tabletop/#s=<blob>`, where the blob is the setup's file text,
minified (the same `serializeScene` the JSON panel saves, `version`
included) and compressed with lz-string's `compressToEncodedURIComponent`.
A browser never sends the hash to a server, so the static site needs no
backend and the setup never leaves the two people's browsers. Opening a link
reads it back through the same check as a pasted or opened file
(`checkSceneText`, then `parseScene`); `share-link.ts` holds both directions.

A link opens straight onto an empty table or the untouched example; a table
holding anything else asks first, and opening is one undo step. A link pasted
into an open Tabletop's address opens the same way. Once read, the hash is
dropped from the address, so a reload keeps the table's own edits. A link
that can't be read says "Couldn't open shared setup." and leaves the table as
it was.

A large setup makes a long link: past about 8000 characters the popover still
copies it but notes that some mail and chat apps may cut it short, and that
Download .json is safer.

Links carry the scene's `version`, and a link made today may be opened years
later. Bumping the schema version must keep every older version importable,
exactly as for files (ADR 0001 and `setup-fixtures/`): a link is a setup
file in another wrapping.

## Slides

`/builder/slides` makes a talk that can show the setup on the Tabletop. A slide is words,
with a saved view of the table behind them or without. There is one table, so a part moved
on it moves on every slide that shows it
([ADR 0004](docs/adr/0004-slides-are-saved-in-the-setup.md)). On a computer it is a mode
of the Tabletop: the button that says **Select** opens a menu with **Slides**. Each mode has
its own address, so a link copied in Slides opens as a talk, and undo in one mode never
touches the other. Parts can't be moved in Slides.

- **On a computer** the strip at the bottom opens into the tray of slides under the pointer,
  and a press keeps it open. It has the theme's colour, and the theme menu is in it.
  The + at the top left adds a text. Buttons are icons, with their name on hover; the theme's is
  Saturn for Space, a train for Station and a set square for Blueprint, on the Tabletop too.
- **The parts' names** are hidden until the tag button shows them, and the browser
  remembers that.

- **Layout** picks what a slide shows beside its words: nothing, the setup, or two halves,
  side by side or one over the other. A half holds the setup, a picture or words, and an empty
  one offers all three. With the setup in one half, **Setup** in the other shows the same table
  a second time from its own view. The setup glides into its half with the camera's flight. A new talk
  opens on words only, and the setup fades in and out between slides. A slide of words keeps
  its view for when it shows the setup again.
- **The view.** The camera has perspective, unlike the Tabletop's. It turns and zooms
  with the Tabletop's own gestures. **Add slide** saves the view as it stands, after the
  slide on screen. The view is locked until the camera button on its thumbnail is on, and a
  drag on a locked slide offers the same button under the pointer. While it is on, the slide's
  edges glow, the texts can't be pressed, and every move is saved to the slide as one undo
  step once it comes to rest. On a slide with two views, a press turns the one it lands on. The tick, Esc or going to another slide locks it again.
- **Between slides** the camera flies from one saved view to the next, starting and ending
  at rest (a minimum-jerk path). The path is worked out from the two views as it flies, so
  nothing about it is saved. The words change like pages, the old ones out to the left and the
  new ones in from the right, the other way round going back. What looks the same on both
  slides stays where it is.
- **The slide being edited** has the shape of the window, so it looks as it will when it
  is presented there. On another shape of screen the camera steps back until the same
  parts fit, and text scales with the slide's area.
- **Text** is typed on the slide. The +, then **Text**, then a press on the slide starts one there, and
  so does a double press on an empty spot. Enter in place of the press puts it where there is room.
  On a split slide its words wrap in the half it was started in. A drag moves it, and it lines up with the margins, the
  middle and other texts; a press selects it and a second press edits it; the dot at its
  corner sets its size, and the bar at its right its width; the arrow keys nudge it.
- **Depth.** The small track under a selected text or picture runs into the slide. Held, it grows
  longer: up pushes the item back among the parts or behind them, down brings it to the front, and
  a press sends it all the way. Parts nearer than it cover it. Between slides near words travel
  faster than far ones.
- **Rotation.** The arrow at a selected item's top right turns it, clockwise as a positive angle, and
  sticks lightly every 45°. A press on it takes the degrees typed.
- **Font.** "Aa" beside the theme sets the whole talk in Gillius, Inter or CMU Serif, in every theme.
- **Markdown** is read in every text and drawn as it is typed: `**bold**`, `*italic*`, `- ` or `1. ` for a
  list, `# ` to `### ` for a title, `` `code` `` and a block of code between two lines of ```` ``` ````. Enter
  goes on with a list, and ends it on an empty item; Tab moves an item in, Shift Tab out; ⌘B and ⌘I
  work on what is selected. The signs show, faint, only on the line being typed. `a*b*c` stays a product,
  and a backslash before a sign shows the sign itself. There are no links, tables or pictures. A talk from
  before version 40 gets those backslashes when it opens, so it looks as it did.
- **Equations** are LaTeX between two `$` signs in any text. From the first `$` on, the slide shows the
  formula and what is typed moves to a small box under it. A formula alone on its line is
  drawn large, "$5 and $6" stays money, and one that is unfinished or wrong stays as typed.
- **Pictures** are pasted, dropped on the slide, or picked with the +. A drag moves one, up to the
  slide's edges, and it lines up as a text does; the dot at its corner resizes it. They lie
  under the texts. The setup only names them: the browser keeps them in IndexedDB, and one
  wider or taller than 2560 px is shrunk to that. A downloaded `.json` has them in it, which
  **Open a .json** in the Tabletop's Setup JSON panel reads. A link leaves them out.
- **The buttons** never change places. On a touch screen **Add slide** and **Delete slide** are beside the
  slides, the text's are in a group of their own, and one with nothing to act on is grey.
  The Delete key takes away the selected text, or the slide when no text is selected.
- **The order** changes by dragging a slide's thumbnail, held first on a touch screen, or
  with Alt and the left and right arrow keys.
- **Presenting** fills the screen where the browser allows it. The arrow keys, Space and a
  clicker's Page Up and Page Down go through the slides; on a phone, a swipe or a press
  at either side does. The ring in the corner fills with the talk and is whole on the
  last slide.
- **A link** copied here opens as a talk. When the visitor's table holds other work, the
  talk plays first, and only closing it asks whether to replace that work.

## Files

| File | What it holds |
| --- | --- |
| `src/components/builder/types.ts` | The data model's one import path; it re-exports the modules below |
| `src/components/builder/scene-model.ts` | The setup's types: components, beams, connections, frames, groups |
| `src/components/builder/builder-constants.ts` | Grid and rotation steps, heights, defaults and ranges |
| `src/components/builder/component-specs.ts` | `COMPONENT_SPECS`, `COMPONENT_FIELDS` and the kind sets |
| `src/components/builder/component-geometry.ts` | Heights, reference points, radii, hosts and stage mounts |
| `src/components/builder/beam-edits.ts` | Beam stop and beam list edits, and the beam-line snap |
| `src/components/builder/aim-angles.ts` | The yaw a part takes from the light around it |
| `src/components/builder/connection-kinds.ts` | Fibre and cable kinds, indices and delays |
| `src/components/builder/frame-outlines.ts` | Frame outlines and frame list edits |
| `src/components/builder/scene-file.ts` | Reading and writing setup files |
| `src/components/builder/picture-store.ts` | The pictures on slides: IndexedDB, and in and out of setup files |
| `src/components/builder/use-builder-scene.ts` | Scene state, undo/redo, autosave |
| `src/components/builder/group-edits.ts` | Edits to several components at once: move, turn, copy, delete, height, mount colour |
| `src/components/builder/use-box-select.ts` | Ctrl/⌘ + click and box select on the canvas, and the touch hold-then-drag box |
| `src/components/builder/scene-theme.ts` | Day/night lighting and backdrop palettes, bound to `data-theme` |
| `src/components/builder/component-models.tsx` | `ComponentMesh`: picks a part's 3D model, with its rings and label |
| `src/components/builder/model-kit.tsx` | What the models are built from: materials, posts, rounded and bevelled blocks |
| `src/components/builder/model-*.tsx` | The 3D models by family: stages, lasers, steering, optics, samples, detectors |
| `src/components/builder/builder-canvas.tsx` | The canvas: what it draws, and post effects |
| `src/components/builder/opening-picture.tsx`, `opening-picture-script.ts` | The picture a repeat visit starts with: taken as the page is left, shown by the page's HTML |
| `public/tabletop-worker.js` | Saves the page and its scripts on the device |
| `src/components/builder/canvas-camera.tsx` | Camera fit, label zoom, orbiting, the table plane under the pointer |
| `src/components/builder/canvas-lighting.tsx` | Lights, shadows, motion shading, render budget, backdrop |
| `src/components/builder/canvas-table.tsx` | The table |
| `src/components/builder/canvas-beams.tsx` | Drawn beams and their hit targets, trace guides |
| `src/components/builder/group-outline.tsx` | The outline round a group on the table |
| `src/components/builder/frame-mesh.tsx` | A frame: flat fill of its outline, one edge strip per side, label, and the edge strips that take a press |
| `src/components/builder/connection-geometry.ts` | A fibre or cable's route and movable middle, keeping its connector leads attached |
| `src/components/builder/connection-path.tsx` | A connection's tube, picking surface, label and selected route handle |
| `src/components/builder/builder-hud.tsx` | The floating islands: the QUOP menu, the +, undo/redo, Share and the ? menu, the panel rail, the camera |
| `src/components/builder/phone-hud.tsx`, `phone-parts-shelf.tsx` | The phone's controls: the bar and its sheets, the QUOP menu, the parts shelf (`src/app/builder/tabletop/touch.css`) |
| `src/components/builder/tablet-hud.tsx`, `tablet-sizes.ts` | The tablet's controls: the parts tray, the panel, the buttons along the top (`src/app/builder/tabletop/tablet.css`) |
| `src/components/builder/touch-controls.tsx`, `part-tile.tsx`, `use-pull-part.ts` | What the phone's and the tablet's controls share: buttons, rows, the QUOP menu, Nudge, a part's tile and pulling it onto the table |
| `src/components/builder/part-groups.ts` | The parts by category, for the parts panel, the phone's shelf and the tablet's tray |
| `src/components/builder/nudge-pad.ts` | The Nudge buttons and which way each arrow points |
| `src/components/builder/builder-hud-props.ts` | What the scene hands the HUD |
| `src/components/builder/hud-lists.tsx` | The rail's lists: light, frames, groups |
| `src/components/builder/show-menu.tsx` | Show and its status strip |
| `src/components/builder/json-panel.tsx`, `hud-dialogs.tsx` | The JSON panel; the import, share and setup brief dialogs |
| `src/components/builder/search-field.tsx`, `mode-badge.tsx` | The search field; the mode badge and its key hints |
| `src/components/builder/corner-fan.tsx` | A corner menu: a column of boxes that unfolds from its trigger along the edge, a keyboard menu |
| `src/components/builder/file-fan.tsx` | The QUOP mark's file menu |
| `src/components/builder/show-boxes.tsx` | Show's row of boxes under the search field, and the slider each box pops |
| `src/components/builder/share-link.ts` | A setup to and from a share link's `#s=` hash |
| `src/components/builder/slides-tool.tsx`, `slides-presenter.tsx`, `slide-texts.tsx` | Slides: the editor, presenting, and the texts on a slide (`src/app/builder/slides/slides.css`) |
| `src/components/builder/slides.ts`, `slide-view.ts`, `slide-layout.ts` | A setup's slides and their edits; the camera on any shape of screen and its flight; where texts go and snap |
| `src/components/builder/slide-camera.tsx` | The slides' camera on the canvas, and their thumbnails |
| `src/components/builder/share-menu.tsx` | The Share button and its column of boxes |
| `src/components/builder/panel-rail.tsx` | The panel rail's slots; what a press does is `rail-slots.ts`, group mode `group-mode.ts` |
| `src/components/builder/setup-brief.ts` | The setup brief: Markdown for an AI assistant to write a setup file, built from `types.ts` |
| `src/components/builder/builder-guide.tsx` | The quick guide: the coach marks and the cheat sheet |
| `src/components/builder/builder-parts-panel.tsx` | The parts panel: grouped parts with icons, and search |
| `src/components/builder/*-inspector.tsx` | Inspector bodies for a component, beam, connection, frame and group; `inspector-fields.tsx` holds their shared rows |
| `src/components/builder/builder-icons.tsx` | The builder's icon set, icon button, and one glyph per part |
| `src/components/builder/builder-scene.tsx` | Orchestration: selection, drag, files |
| `src/components/builder/use-scene-keys.ts` | Keyboard shortcuts and the browser's copy, cut and paste |
| `src/components/builder/use-share-links.ts` | Share links in the address, at opening and pasted later |
| `src/components/builder/scene-edit-state.ts`, `setup-export.ts` | Edit modes and drag state; setup file and PNG export |

## Known gaps

- A beam can pass through any component. Nothing checks that the light could
  really take that path.
- Components can overlap; there is no collision check.
- Marking a beam line, by tinting its mounts the beam's colour, is up to you.
  Nothing enforces it.
- There are no ruler or dimension annotations yet.
- A fibre or cable can pass under other parts; moving its route is up to you.
  Its delay comes from the length you type, not from the route.
