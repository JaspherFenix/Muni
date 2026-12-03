const dialog = document.querySelector("#letterExample");
const kind = dialog.querySelector("#exampleKind");
const title = dialog.querySelector("#exampleTitle");
const message = dialog.querySelector("#exampleMessage");
const sketchTitle = dialog.querySelector("#exampleSketchTitle");
const sketch = dialog.querySelector(".muni-example-sketch path");

const samples = {
  confession: {
    kind: "Confession",
    recipient: "Cess",
    message: "I still think about the walk home when it started raining and neither of us wanted to hurry. I was looking for the right moment to say I liked you. I think that was it.",
    sketchTitle: "An ink sketch of a person with wavy hair",
    strokes: "M38 89Q25 64 42 38T83 22Q108 21 119 44T119 91M39 74Q38 58 47 51Q63 48 78 37Q88 49 110 52Q119 60 116 78M42 78Q38 85 48 94Q54 114 76 119Q100 117 108 93Q118 88 114 79M56 75q8-5 15 0m16 0q8-5 15 0m-22 3-3 13 6 1m-15 8q11 7 21 0M64 116v12q-23 4-37 19m64-31v12q26 5 40 19M33 96q-5 18 5 30m80-34q6 20-3 33",
  },
  thanks: {
    kind: "Thank you",
    recipient: "Mara",
    message: "You saved me a seat every Friday, long before I knew how to ask. It probably felt like a small thing to you. It made the room feel like somewhere I belonged.",
    sketchTitle: "An ink sketch of a smiling person with round glasses",
    strokes: "M43 62Q37 38 57 29Q68 13 87 27Q102 24 115 45L114 68Q102 65 94 44Q68 58 43 62M46 72q-8-5-8 5t10 12Q56 113 81 116Q105 111 113 89q10-3 10-12t-9-6M54 76a10 9 0 1 0 20 0a10 9 0 1 0-20 0m31 0a10 9 0 1 0 20 0a10 9 0 1 0-20 0m-11-1q5-4 11 0M70 96q12 15 23-1m-28 17-3 16q-20 5-33 18m67-34 3 16q19 5 32 18",
  },
  apology: {
    kind: "Apology",
    recipient: "Ben",
    message: "I made a joke when you were trying to tell me something that mattered. I wish I had listened instead. I'm sorry I made it harder for you to talk to me.",
    sketchTitle: "An ink sketch of a person looking to the side",
    strokes: "M51 97Q39 85 38 67Q36 40 60 28Q90 13 108 43Q111 58 107 65L119 82L108 85L107 101Q102 115 82 114M39 61q5-24 26-27m-12 21q17-7 35-15q9-4 21 6M63 81q-6-7-11-2q-6 8 4 15l7 1m28-25q7-5 13-1m-12 30q8 3 15-1M61 105l-7 24q-18 4-30 17m59-32 8 14q20 3 35 17m-73-15q14 13 37 0",
  },
  memory: {
    kind: "Memory",
    recipient: "Ms. Reyes",
    message: "I remember the afternoon you stopped class to let us watch the rain. We sat quietly at the windows for a whole minute. Whenever I hear rain on a tin roof, I'm back in that room.",
    sketchTitle: "An ink sketch of a person with their hair tied up",
    strokes: "M54 39Q46 21 61 15Q78 10 84 27M37 75Q35 52 52 40Q67 24 91 31Q119 34 121 66Q117 77 116 86M43 73Q63 70 80 47Q93 62 114 72M45 80q-11-4-9 6q1 8 11 10Q53 112 71 119Q92 124 108 103L114 86M56 80q7-5 14-1m18 0q8-5 15 1m-20 1-4 14 5 1m-15 7q11 8 23 0m-28 14-4 13q-20 3-34 16m68-29 5 13q19 4 33 16",
  },
};

let opener;

document.querySelectorAll("[data-letter-sample]").forEach((button) => {
  button.addEventListener("click", () => {
    const sample = samples[button.dataset.letterSample];
    dialog.dataset.kind = button.dataset.letterSample;
    kind.textContent = sample.kind + " / Sample letter";
    title.textContent = "To " + sample.recipient;
    message.textContent = sample.message;
    sketchTitle.textContent = sample.sketchTitle;
    sketch.setAttribute("d", sample.strokes);
    opener = button;
    dialog.showModal();
  });
});

dialog.addEventListener("click", (event) => {
  if (event.target !== dialog) return;
  const { left, right, top, bottom } = dialog.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
    dialog.close();
  }
});

dialog.addEventListener("close", () => opener?.focus());
