export type Level = 0 | 1 | 2 | 3 | 4;

/** `weekday` runs from 0 (Sunday) to 6 (Saturday), the row in GitHub's graph. */
export type Day = { weekday: number; count: number; level: Level };

/** The current week, and sometimes the first, holds fewer than seven days. */
export type Week = Day[];

const LEVELS: Record<string, Level> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

const QUERY = `query ($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        weeks { contributionDays { weekday contributionCount contributionLevel } }
      }
    }
  }
}`;

type Response = {
  errors?: { message: string }[];
  data?: {
    user: {
      contributionsCollection: {
        contributionCalendar: {
          weeks: {
            contributionDays: {
              weekday: number;
              contributionCount: number;
              contributionLevel: string;
            }[];
          }[];
        };
      };
    } | null;
  };
};

export async function fetchCalendar(options: {
  username: string;
  token: string;
  url: string;
}): Promise<Week[]> {
  const response = await fetch(options.url, {
    method: "POST",
    headers: {
      authorization: `bearer ${options.token}`,
      "content-type": "application/json",
      "user-agent": "hop",
    },
    body: JSON.stringify({ query: QUERY, variables: { login: options.username } }),
  });
  if (!response.ok) {
    throw new Error(`GitHub API answered ${response.status} ${response.statusText}`);
  }

  const { data, errors } = (await response.json()) as Response;
  if (errors?.length) {
    throw new Error(`GitHub API error: ${errors.map((e) => e.message).join("; ")}`);
  }
  if (!data?.user) throw new Error(`GitHub user "${options.username}" was not found`);

  return data.user.contributionsCollection.contributionCalendar.weeks.map((week) =>
    week.contributionDays.map((day) => {
      const level = LEVELS[day.contributionLevel];
      if (level === undefined) {
        throw new Error(`Unknown contribution level "${day.contributionLevel}"`);
      }
      return { weekday: day.weekday, count: day.contributionCount, level };
    }),
  );
}
