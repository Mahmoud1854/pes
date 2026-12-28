const DIVISIONS_URL = new URL("../data/divisions.json", import.meta.url);

function isValidDivision(entry) {
  return (
    entry &&
    Number.isInteger(entry.division) &&
    entry.division > 0 &&
    Number.isFinite(entry.minPoints) &&
    entry.minPoints >= 0 &&
    Number.isFinite(entry.aiOverall) &&
    entry.aiOverall > 0 &&
    (entry.rewardCardId === null ||
      entry.rewardCardId === undefined ||
      Number.isInteger(entry.rewardCardId))
  );
}

export async function loadDivisions() {
  let response;

  try {
    response = await fetch(DIVISIONS_URL);
  } catch (error) {
    throw new Error(
      "The divisions file could not be loaded. Serve the project from a local web server.",
      { cause: error }
    );
  }

  if (!response.ok) {
    throw new Error(`The divisions file returned ${response.status}.`);
  }

  const data = await response.json();
  if (!data || !Array.isArray(data.divisions)) {
    throw new Error("The divisions file is not valid.");
  }

  const divisions = data.divisions.filter(isValidDivision);
  if (divisions.length === 0) {
    throw new Error("There are no valid divisions in the file.");
  }

  const points = data.pointsPerResult ?? {};
  const config = {
    matchesPerDay: Number.isInteger(data.matchesPerDay)
      ? Math.max(1, data.matchesPerDay)
      : 10,
    pointsPerResult: {
      win: Number.isFinite(points.win) ? Math.floor(points.win) : 50,
      draw: Number.isFinite(points.draw) ? Math.floor(points.draw) : 20,
      loss: Number.isFinite(points.loss) ? Math.floor(points.loss) : -15,
    },
    divisions: divisions.map((entry) => ({
      division: entry.division,
      minPoints: Math.floor(entry.minPoints),
      aiOverall: entry.aiOverall,
      rewardCardId: Number.isInteger(entry.rewardCardId)
        ? entry.rewardCardId
        : null,
    })),
  };

  return config;
}
