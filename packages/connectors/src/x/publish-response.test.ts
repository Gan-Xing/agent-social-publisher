import assert from "node:assert/strict";
import test from "node:test";

import {
  extractPublishedStatusUrlFromPayload,
  normalizePublishedStatusUrl
} from "./browser.js";

test("extractPublishedStatusUrlFromPayload builds a username status url from rest_id and screen_name", () => {
  const url = extractPublishedStatusUrlFromPayload({
    data: {
      create_tweet: {
        tweet_results: {
          result: {
            core: {
              user_results: {
                result: {
                  legacy: {
                    screen_name: "realganxing"
                  }
                }
              }
            },
            rest_id: "2030815462016029138"
          }
        }
      }
    }
  });

  assert.equal(url, "https://x.com/realganxing/status/2030815462016029138");
});

test("extractPublishedStatusUrlFromPayload returns a direct x status url when present", () => {
  const url = extractPublishedStatusUrlFromPayload({
    data: {
      permalink: "https://x.com/example/status/2030815462016029138"
    }
  });

  assert.equal(url, "https://x.com/example/status/2030815462016029138");
});

test("normalizePublishedStatusUrl converts i/status to a profile status path", () => {
  const url = normalizePublishedStatusUrl(
    "https://x.com/i/status/2030815462016029138",
    "https://x.com/realganxing"
  );

  assert.equal(url, "https://x.com/realganxing/status/2030815462016029138");
});

test("normalizePublishedStatusUrl keeps username status path unchanged", () => {
  const url = normalizePublishedStatusUrl(
    "https://x.com/example/status/2030815462016029138",
    "https://x.com/realganxing"
  );

  assert.equal(url, "https://x.com/example/status/2030815462016029138");
});
