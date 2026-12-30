# QUOP

The lab's public site and tools. This glossary covers the Experiment Builder, a
notebook for sketching setups on an optical table (see `BUILDER.md`), and the
plotters. On the site the builder is called the **Tabletop**, the one tool in
the **Builder** section; the glossary keeps its own name for it.

## Experiment Builder

**Theme**:
The site's saved visual setting: Station (the default), Space (once called 2001), or Blueprint. It
belongs to the browser, not a Setup. The Tabletop currently has Station and
Space designs; other pages use Station styling while their themes are developed.
_Avoid_: look, skin, appearance

**Monitor**:
An ideal, lossless screen placed square to traced light to show it at that point: the beam's cross-section, path length, power, polarization, Beam size, waist, and the difference between paths that meet there, with the overlap of their spots. It has no surfaces, so it never changes the trace, and it is never in a Beam's path or an Aim.
_Avoid_: probe (it clashes with pump–probe), sensor, tap

**Mode**:
Day or night lighting and colours, chosen independently of Theme. It follows
the browser's colour scheme until the viewer chooses a mode.
_Avoid_: look, skin, appearance

**Table**:
The working plane components stand on: the breadboard's surface, at height 0. It has no edges; a setup is as large as its components make it.
_Avoid_: board, bench, grid

**Setup**:
Everything placed on the table, its components and beams, as saved to or opened from a setup file. A setup file saved by any release from 1.0 on keeps opening, with nothing dropped, in every later release.
_Avoid_: layout, scene, project

**Slide**:
One view of the table with words over it, saved in the setup in the order they are presented. Every slide shows the same components, so moving one on the table moves it on all of them.
_Avoid_: page, scene, frame (a frame is an outline on the table)

**Component**:
One piece of bench hardware placed on the table: a laser, a mirror, a lens, a detector.
_Avoid_: part, element, object

**Height**:
How far a component's optical centre sits above the breadboard, in mm. Each component has its own; for a component on a post, the post's length sets it, and a floating component simply sits there. The default is the standard beam height.
_Avoid_: z, elevation, lift, stretch

**Beam height**:
The default height, 100 mm, that a component gets when first placed: the height the lab's posts are cut for. A convention for straight beams, not a constraint.
_Avoid_: optical axis

**Beam**:
Light traced from a Laser source through Component surfaces in 3D. The trace follows each Component's optical rule, so a Beam can split, reflect, pass through, miss an aperture or stop. An author may save an ordered path through Components to record the intended route and give a branch its colour, label and visibility. A saved path that disagrees with the trace remains visible as a hand-drawn Beam. A Laser source that is switched off is not traced, and a saved path that starts at it is not drawn.
_Avoid_: ray, trace

**Aim**:
The Component a Mirror, D mirror, Dichroic mirror or Beam cube sends reflected light toward. The Tabletop works out its orientation from the incoming direction and the target's Reference point. If the target is missing, the optic keeps its last orientation and waits.

**Fold**:
The side an unaimed Mirror or Beam cube sends incoming light toward at 45°. Its saved value is `1` or `-1`; F flips the side.

**Traced beam**:
The visible result of following light from a Laser source through Component surfaces. By default, every lit Laser draws all of its light as tubes whose radius follows Beam size and whose brightness follows power. Clicking light selects its branch to hide it or override its colour and label. The earlier view (`?beams=1`) shows fading orange guides and draws saved paths with their width, opacity, halo and Direction arrow setting.

**Beam tree**:
The paths one Laser source's light takes. A Beam cube splits a path into transmitted and reflected branches, each carrying its own Path length and share of the source's power.
Saved Beam paths with the same first Component form a matching tree: one is the trunk and later paths can name a parent branch. A branch may inherit its parent's colour, label and hidden state until it sets its own. The saved tree records intent and appearance; the traced tree follows surfaces. Under Beam drawing v2 a click on traced light selects its branch, the traced route from its Laser to where that light ends; a hide, name or colour set on it is saved as a Beam along that route, and nothing is saved before.

**Direction arrow**:
A flat arrow drawn on the table under each leg of a drawn Beam in the earlier view (`?beams=1`), a little after the leg leaves its Component, pointing the way the light goes, as you would draw one with a marker on an optical table. The default view reads direction on Monitors. It is a marking on the table, not part of the light, so it is drawn in its laser's marker (the light's colour toned toward the theme's marker ink) rather than in the light's own colour, and keeps one size whatever the Beam's width; a leg that mostly rises or falls, such as a periscope's, has none. Each Beam can turn it off, which also draws that Beam as a glow without its core; the setup file keeps this as `arrows: false`.
_Avoid_: chevron, cone, beam arrow

**Polarization**:
The orientation and relative phase of a Beam's electric field across its direction of travel. A Laser starts with linear polarization; a λ/2 plate turns it, a Polarizer projects it and removes rejected power, and a Faraday rotator turns it in the same lab direction on a return trip. A Mirror carries it through a 3D turn and may add a specified phase difference between S and P. Each traced branch carries its own polarization and fraction of the Laser's power. Branches are not recombined for interference. Monitors read it in the default view. In the earlier view, a small mark on the guides just before and after each Component shows it: a double arrow for linear light, an ellipse or circle with an arrowhead in the field's turning sense for elliptical or circular light, drawn across the beam in the plane the field swings in.

**Beam size**:
A traced Beam's 1/e² intensity radius, worked out from its Laser source's waist, wavelength and M² by the complex beam parameter, $q = z + i z_R$. Free space adds the distance to $q$; a Lens takes it to $q' = q f/(f - q)$. No other Component changes it, so a Mirror, a window or a Beam cube leaves the size alone, and the beam stays round: a tilted lens has no astigmatism. A Component whose aperture lets through under 99% of the beam's power is flagged as clipping it. Beam drawing v2 draws a traced leg as a tube this radius times the Setup's **Beam size** setting (`beamSize`, ×4 by default); that setting changes only the drawing.
_Avoid_: spot size, beam diameter

**S and P**:
The two field directions at a surface: S is perpendicular to its plane of incidence, P lies in that plane. They depend on the incoming Beam direction and the surface, rather than table-wide horizontal and vertical.

**Beam list**:
A Setup's saved Beam paths in the order the author keeps them, saved with the Setup. When two aimed Components send light to the same Mirror, the first path in this list chooses which incoming direction settles its orientation. A saved path that agrees with traced light gives its branch a label and colour for inspection, without drawing a second Beam; a path that differs remains visible as a hand-drawn Beam. The default Light panel lists Lasers and Monitors rather than routes; the earlier view shows saved paths and their traced Path lengths.
_Avoid_: beam order, layer order

**Hidden beam**:
A saved Beam branch the author has hidden from its Branch inspector, or with its eye button in the earlier view. Its traced segments and any hand-drawn path are left out of the view and PNG export. The default Light panel's hidden-branch button finds it so it can be shown again. It still counts in Path lengths; hiding it does not change the light's physical route or any Component orientation. The hidden state is saved with the Setup. Selecting a hidden hand-drawn path shows a faint glow on screen so it can still be edited; the export leaves it out.
_Avoid_: deleted beam, disabled beam, muted beam

**Path length**:
The 3D length of a traced Beam through the Component surfaces it reaches, in mm; the basis of its time of flight. A Laser source's built-in path and a Delay line's delay are added to the corresponding branch. A saved Beam path also retains its measured length when it disagrees with the trace.

**Reference point**:
Where a beam meets a component, for drawing and for path length. For most components it is the optical centre. A detector's is its entrance: a photodiode's or single-photon detector's front window, a camera's lens-mount face, a spectrometer's entrance port. An objective's is its threaded plate, the pupil end, whichever side the beam comes from. A laser source's is its output face, where the light leaves it, and a fibre collimator's its lens window, where light leaves or enters the fibre. A component with a port is placed, snapped and saved by it, its body drawn behind; the distance between two positions is the beam between them.
_Avoid_: aperture, anchor

**Frame**:
A labelled outline drawn on the table to mark an area, such as one breadboard or an enclosure. Its sides all run along the table's x or z axes, so it is a rectangle or a right-angled floor-plan shape such as an L or a U; it is never rotated. It is drawn either filled with a faint tint of its colour or as the coloured outline alone. A drawing aid only: it constrains nothing and adds nothing to any path. A setup can have any number; each can be hidden from its eye button.
_Avoid_: table, border, region, zone, polygon

**Group**:
A named set of components on the table that hide, select and move together, such as the parts of one experiment when a table holds several. A component may be in several groups, as a mirror shared by two experiments is, and groups do not nest; a frame can belong to a group too, but a beam or connection never does. Hiding a group takes its members out of the drawing, but a component, beam or connection stays drawn while any group it belongs to, or any of its stops, is shown; hidden components still count in path lengths. Deleting a group ungroups its members, which stay on the table; an emptied group stays until it is deleted.
_Avoid_: assembly, experiment, sub-setup, selection (a selection is whatever is picked right now; a group is saved with the setup)

**Setup brief**:
Instructions, in Markdown, for an AI assistant to write a setup file from a description of an experiment: the file's shape, every kind of component, and the table's conventions. The author copies it from the builder and pastes it as a prompt; the file the assistant writes opens like any other setup.
_Avoid_: prompt, skill, AI instructions

**Beam line**:
The set of mounts serving one beam, marked by tinting those mounts the beam's colour.

**Connection**:
A fibre (optical) or a cable (electrical, such as coax) between any two different components, whether or not they have modelled physical connectors. It is drawn as a tube lying on the table. It is not a beam: it adds nothing to any path length, and no mirror or detector takes its angle from it. Its delay comes from the length the author types, never from the drawn route.
_Avoid_: link, wire, patch cord, fibre beam

**Beam cube**:
A cube that divides a beam in two, at the reflective plane across its diagonal. Polarizing and non-polarizing cubes look the same on a bench, so they are one kind of Component with an optical-rule setting. A non-polarizing cube divides power 50/50; a polarizing cube transmits P and reflects S. Older Setups keep the non-polarizing rule.
_Avoid_: beam splitter, PBS, PBS cube, beamsplitter plate

**D mirror**:
Half a 1" Mirror cut along a diameter, for sending one Beam away while another passes close by its straight edge. Its Reference point is the middle of its glass.
_Avoid_: pickoff, half mirror, edge mirror

**Dichroic mirror**:
A Mirror that reflects light on one side of its cutoff wavelength and passes the other. It joins two Beams on one line, or parts them.
_Avoid_: dichroic beam splitter, wavelength filter, hot mirror

**Quarter-wave plate**:
A waveplate that turns linear light at 45° to its fast axis circular. The half-wave plate, which turns linear light to another angle, is a separate kind of Component.
_Avoid_: retarder, λ/4 filter

**Nonlinear crystal**:
A crystal that sends part of the light on at half its wavelength, along the same line. That part is its **doubled light**, and is a Beam of its own.
_Avoid_: BBO, frequency doubler, SHG stage

**Delay line**:
A translation stage with a V of two mirrors on its carriage, standing across a beam line: two fold mirrors at its port send the light down the rail to the carriage's mirrors, across and back, and it leaves along the line it came in on. The beam is drawn through its port; its minimum delay (the path with the stage at 0, not drawn, like a laser's built-in path) plus twice its position (how far the stage has travelled) is added to the beam's path length.
_Avoid_: delay stage, translation stage, retro

**Translation stage**:
A fixed visual mount for one optic, placed separately on the table. Its selected X, Y and Z axes determine the visible plates and thumbscrews, not travel. Moving or turning it carries the mounted optic. It adds no beam path length; use a delay line for optical delay.

**Periscope**:
One Component that takes a Beam up or down to a new height: an upright post with a fixed 45° mirror at its height and a second mirror its rise above (or below) it, turning in yaw only (RS99 style). The light always leaves level, straight on, at its turn, or toward its aim. The leg between its mirrors counts in Path length. Two stacked Mirrors aimed at each other also work (ADR 0003).
_Avoid_: beam elevator, riser

**Mode**:
The light standing inside a cavity, drawn as a Gaussian envelope between its mirrors. Part of the cavity, not a beam: it is not drawn by the author and adds nothing to any path length.
_Avoid_: cavity beam

**Host**:
A trap or cavity that a particle has been placed in. A particle with a host sits at the host's centre and moves with it.
_Avoid_: parent, container

**Panel**:
A box of content floating over the table (Parts, Inspector, Beams, Frames, Groups, Brief, JSON) that the author can move, minimise and resize. How the panels are arranged belongs to the author's browser, not to the setup.
_Avoid_: window, island, layout

**Toolbar**:
A strip of buttons pinned over the table (File, Add, Tools, View). It never moves, so it can always be reached.
_Avoid_: island, panel

## Plotters

**Image view**:
A 2D frame drawn flat, each pixel's value shown as a colour from a colormap.
_Avoid_: heatmap, 2D view, colormap view

**Surface view**:
A 2D frame drawn as a landscape in 3D: pixel position across the ground, pixel value as elevation, coloured with the same colormap as the Image view.
_Avoid_: 3D view, height map, mesh plot

**Row 0**:
The first row stored in a FITS file. Both views draw it at the bottom, as DS9 and astropy's `origin='lower'` do, so a frame comes out the same way up as in those tools. The pointer readout, the Slice and the ticks use the file's numbers: the bottom row reads y = 0.
_Avoid_: top row, first line

**Slice**:
One row or one column of a frame, plotted as a 1D profile.
_Avoid_: cut, line-out, cross-section

**Slice plane**:
The thin upright rectangle in the Surface view that marks where the current slice cuts through the landscape.
_Avoid_: cutting plane, slice marker

**Pixel aspect**:
How tall one pixel is drawn relative to its width, shared by the Image view and the Surface view. 1 is true pixels; the frame's width ÷ height draws the whole frame as a square.
_Avoid_: aspect ratio (ambiguous: the frame's or the pixel's), footprint, stretch

**Full header**:
Every card of a FITS header, in file order, with its keyword, value and comment.
_Avoid_: metadata, raw header

**CSV**:
A text table, one record per line, its cells separated by commas or by tabs, whatever the file is called (`.csv`, `.tsv`, `.txt`). The CSV plotters keep the name for all of them.
_Avoid_: TSV or text file as a separate kind, delimited file

**Series in**:
Which way a CSV's series run: down its columns (each column is a series, as in a spreadsheet) or along its rows (each row is a series, as in a wide spectrometer export). The plotter guesses when a file is opened; the user can turn it.
_Avoid_: layout, orientation, transpose

**Clock column**:
A CSV column of times of day (`11:48:35`, `11.48.35`), read as time running on from the first reading, past midnight into the next day. It is what the other columns are plotted against, never plotted itself.
_Avoid_: timestamp (that has a date), time column (the Time CSV plotter's numeric time)
