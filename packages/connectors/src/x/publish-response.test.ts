import assert from "node:assert/strict";
import test from "node:test";

import { extractPublishedStatusUrlFromPayload } from "./browser.js";

test("extractPublishedStatusUrlFromPayload builds an i/status url from rest_id", () => {
  const url = extractPublishedStatusUrlFromPayload({
    data: {
      create_tweet: {
        tweet_results: {
          result: {
            rest_id: "2030815462016029138"
          }
        }
      }
    }
  });

  assert.equal(url, "https://x.com/i/status/2030815462016029138");
});

test("extractPublishedStatusUrlFromPayload returns a direct x status url when present", () => {
  const url = extractPublishedStatusUrlFromPayload({
    data: {
      permalink: "https://x.com/example/status/2030815462016029138"
    }
  });

  assert.equal(url, "https://x.com/example/status/2030815462016029138");
});
