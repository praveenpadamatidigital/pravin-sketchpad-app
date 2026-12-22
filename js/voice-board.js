/*
 * voice-board.js
 * One job: carry out the spoken shape commands of js/voice-shapes.js on the board.
 *
 * VoiceBoard.actions(app) returns one function per command type. Each one changes the shapes, draws them at once and
 * returns the message for the user. Saving and syncing go on in the background. Positions come from js/shape-actions.js.
 *
 * app, given by the page:
 *   items(), setItems(list)      the shapes of the open page
 *   selected(), select(id)       the selected shape's id
 *   remember()                   keep the current board for Undo; call it once, before a change
 *   changed()                    save, and draw the board now
 *   newShape(shape, w, h), newArrow(ends)   an unsaved shape in the current pen colour
 *   bounds(it), moveItemBy(it, dx, dy)
 *   freeSpot(w, h)               an empty place in view
 *   askWhich(resume)             ask which shape; resume(name) finishes the command
 *   show(how, bounds)            "in", "out", "fit", or "to" a rectangle
 *   speak(text)                  read aloud
 */
(function () {
  "use strict";

  const Actions = window.ShapeActions, Box = window.VoiceBox;
  const SIZES = { rect: [190, 66], diamond: [170, 110], database: [130, 110], cloud: [180, 110], ellipse: [140, 90], queue: [190, 60], group: [320, 220] };
  const NAMES = { rect: "box", ellipse: "circle", group: "section" };
  const isBoxLike = it => it.kind === "box" || it.kind === "sticky";
  const capital = text => text.replace(/^[a-z]/, c => c.toUpperCase());

  function actions(app) {
    const boxes = except => app.items().filter(i => isBoxLike(i) && !(except || []).includes(i));
    // Free places are looked for around shapes, not around the sections that hold them.
    const taken = except => boxes(except).filter(i => i.shape !== "group").map(app.bounds);
    const numberOf = it => (Box.numbering(app.items()).find(n => n.item === it) || {}).number || "";
    const nameOf = it => {
      const label = (it.label || "").slice(0, Box.promptStart(it.label) >= 0 ? Box.promptStart(it.label) : undefined).trim().split("\n")[0];
      return label ? '"' + label.slice(0, 28) + '"' : NAMES[it.shape] || it.shape || it.kind;
    };
    const find = name => (name ? Box.find(name, app.items(), app.selected()) : app.items().find(i => i.id === app.selected())) || null;
    const notFound = name => 'I could not find "' + name + '". Use its number.';

    // Runs action(shape, command) on the shape the command names, or on the selected one, or asks which one.
    const onTarget = action => function run(command) {
      const it = find(command.target);
      if (it) return action(it, command);
      return command.target ? notFound(command.target) : app.askWhich(name => run({ ...command, target: name }));
    };

    // Where a w x h shape goes for a place such as { where: "below", target: "2.1" }. Returns { x, y } or { problem }.
    function spotFor(place, w, h, moving) {
      const near = find(place.target);
      if (!near) return { problem: notFound(place.target) };
      if (near === moving) return { problem: "That is the same shape." };
      if (place.where !== "inside") return Actions.beside(place.where, app.bounds(near), w, h, taken([moving]));
      const spot = near.shape === "group" ? Actions.inside(app.bounds(near), w, h, taken([moving])) : null;
      return spot || { problem: near.shape === "group" ? "There is no free space in " + nameOf(near) + ". Make it bigger first." : nameOf(near) + " is not a section. Say below, above, left of or right of it." };
    }

    return {
      create(command) {
        let [w, h] = SIZES[command.shape];
        if (command.shape !== "group" && command.text) { // room for the words
          w = Math.min(300, Math.max(w, command.text.length * 8 + 48));
          h = Math.max(h, 36 + Math.ceil(command.text.length / 26) * 22);
        }
        const spot = command.place ? spotFor(command.place, w, h, null) : app.freeSpot(w, h);
        if (spot.problem) return spot.problem;
        app.remember();
        const it = app.newShape(command.shape, w, h);
        Object.assign(it, { x: spot.x, y: spot.y, label: capital(command.text) });
        app.setItems(command.shape === "group" ? [it, ...app.items()] : [...app.items(), it]); // sections lie behind the boxes
        app.select(it.id);
        app.changed();
        return "Added " + (NAMES[it.shape] || it.shape) + " " + numberOf(it);
      },

      connect(command) {
        const from = find(command.from), to = find(command.to);
        if (!from || !to) return !from && !command.from ? "Say both boxes, for example: connect 1.1 to 2.3" : notFound(!from ? command.from : command.to);
        if (from === to || !isBoxLike(from) || !isBoxLike(to)) return "An arrow needs two different boxes.";
        app.remember();
        app.setItems([...app.items(), app.newArrow(Actions.arrowBetween(app.bounds(from), app.bounds(to)))]);
        app.changed();
        return "Connected " + nameOf(from) + " to " + nameOf(to);
      },

      section(command) {
        const found = command.targets.map(find), missing = found.findIndex(i => !i);
        if (missing >= 0) return notFound(command.targets[missing] || "that box");
        app.remember();
        const it = Object.assign(app.newShape("group", 0, 0), Actions.around(found.map(app.bounds)), { label: capital(command.text) });
        app.setItems([it, ...app.items()]);
        app.select(it.id);
        app.changed();
        return "Grouped " + found.length + " shapes in a section";
      },

      move: onTarget((it, command) => {
        const r = app.bounds(it);
        let by;
        if (command.place) {
          const spot = spotFor(command.place, r.x2 - r.x1, r.y2 - r.y1, it);
          if (spot.problem) return spot.problem;
          by = { dx: spot.x - r.x1, dy: spot.y - r.y1 };
        } else by = Actions.step(command.direction, command.size);
        app.remember();
        Actions.move(it, by.dx, by.dy, app.items(), app.bounds, app.moveItemBy);
        app.select(it.id);
        app.changed();
        return "Moved " + nameOf(it) + (command.direction ? " " + command.direction : "");
      }),

      size: onTarget((it, command) => {
        if (!isBoxLike(it)) return "Only boxes and notes can change size.";
        app.remember();
        Actions.resize(it, command.wide, command.tall, command.size);
        app.select(it.id);
        app.changed();
        return nameOf(it) + " is " + command.word;
      }),

      retext: onTarget((it, command) => {
        if (it.kind === "stroke") return "A pen drawing has no text.";
        app.remember();
        it.label = capital(command.text);
        app.select(it.id);
        app.changed();
        return command.text ? "Text is now " + nameOf(it) : "Text cleared";
      }),

      duplicate: onTarget(it => {
        const r = app.bounds(it), copy = { ...JSON.parse(JSON.stringify(it)), id: app.newShape("rect", 0, 0).id };
        const spot = Actions.beside("right", r, r.x2 - r.x1, r.y2 - r.y1, taken());
        app.remember();
        app.moveItemBy(copy, spot.x - r.x1, spot.y - r.y1);
        app.setItems([...app.items(), copy]);
        app.select(copy.id);
        app.changed();
        return "Copied " + nameOf(it);
      }),

      delete: onTarget(it => {
        const name = nameOf(it);
        app.remember();
        app.setItems(app.items().filter(i => i !== it)); // a section goes alone, its boxes stay
        app.select(null);
        app.changed();
        return "Deleted " + name + ". Say undo to bring it back.";
      }),

      select: onTarget(it => {
        app.select(it.id);
        app.changed();
        return "Selected " + nameOf(it);
      }),

      zoom(command) {
        if (command.how !== "to") { app.show(command.how); return command.how === "fit" ? "Showing the whole board" : "Zoom " + command.how; }
        return onTarget(it => { app.show("to", app.bounds(it)); return "Showing " + nameOf(it); })(command);
      },

      read(command) {
        const textOf = it => { // prompts such as "(Write your #2 must-win outcome)" are not read
          const at = Box.promptStart(it.label), text = (at >= 0 ? it.label.slice(0, at) : it.label || "").trim().replace(/\n+/g, ". ");
          return text || "Empty";
        };
        const all = Box.numbering(app.items());
        const read = list => {
          const text = list.filter(n => n.item.label).map(n => textOf(n.item)).join(". ");
          return app.speak(text || "There is no text.") ? "Reading\u2026 press the microphone to stop" : "This browser cannot read aloud.";
        };
        if (command.all) return read(all);
        return onTarget(it => {
          const own = all.find(n => n.item === it);
          return read(own ? all.filter(n => n === own || n.number.startsWith(own.number + ".")) : [{ item: it }]);
        })(command);
      }
    };
  }

  window.VoiceBoard = { actions };
})();
