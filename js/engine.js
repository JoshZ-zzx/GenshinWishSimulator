      function fiveRate(nextPity) {
        if (nextPity >= 90) {
          return 1;
        }

        if (nextPity <= 73) {
          return .006;
        }

        return Math.min(
          1,
          .006 + .06 * (nextPity - 73)
        );
      }

      function fourRate(nextPity) {
        if (nextPity >= 10) {
          return 1;
        }

        if (nextPity === 9) {
          return .561;
        }

        return .051;
      }

      // Chronicled Wish (集录祈愿). Rules: independent pity counters, a player-chosen
      // target (character or weapon) and a one-point fate value that resets on every
      // target change or target hit. The 5-star pity carries across periods, fate does not.

      function rollRarity(nextFivePity, nextFourPity, random) {
        var five = fiveRate(nextFivePity);
        var four = Math.min(fourRate(nextFourPity), 1 - five);
        var roll = random();

        if (roll < five) {
          return 5;
        }

        if (roll < five + four) {
          return 4;
        }

        return 3;
      }

      function pickFrom(list, random) {
        return list[Math.floor(random() * list.length)];
      }

      function chronicledTargetPool(banner, type) {
        return type === "武器"
          ? banner.fiveWeapons
          : banner.fiveCharacters;
      }

      function chronicledFiveOutcome(state, banner, random) {
        var pool = chronicledTargetPool(banner, state.targetType);

        var others = pool.filter(function (name) {
          return name !== state.targetName;
        });

        var hit = true;
        var mechanism;

        if (state.fate >= 1) {
          mechanism = "命定值已满：必定获得定轨目标";
        } else if (!others.length || random() < .5) {
          mechanism = "命定值为 0：50% 命中定轨目标";
        } else {
          hit = false;
          mechanism = "未命中定轨：获得同类其他五星，命定值 +1";
        }

        state.fate = hit ? 0 : 1;

        return {
          rarity: 5,
          name: hit ? state.targetName : pickFrom(others, random),
          type: state.targetType,
          isTarget: hit,
          mechanism: mechanism
        };
      }

      function chronicledPull(state, banner, random) {
        var nextFive = state.fivePity + 1;
        var nextFour = state.fourPity + 1;
        var rarity = rollRarity(nextFive, nextFour, random);
        var item;

        if (rarity === 5) {
          item = chronicledFiveOutcome(state, banner, random);

          item.pity = nextFive;
          item.mechanism =
            (nextFive >= 90
              ? "五星硬保底 · "
              : nextFive >= 74
                ? "五星软保底 · "
                : "") + item.mechanism;

          state.fivePity = 0;
          state.fourPity += 1;
        } else if (rarity === 4) {
          var isCharacter = random() < .5;

          item = {
            rarity: 4,
            type: isCharacter ? "角色" : "武器",
            name: pickFrom(
              isCharacter
                ? banner.fourCharacters
                : banner.fourWeapons,
              random
            ),
            pity: nextFour,
            mechanism:
              (nextFour >= 10
                ? "四星保底补发 · "
                : nextFour === 9
                  ? "四星软保底 · "
                  : "") + "不受定轨影响，从本期四星清单随机"
          };

          state.fivePity += 1;
          state.fourPity = 0;
        } else {
          item = {
            rarity: 3,
            type: "武器",
            name: pickFrom(banner.threeWeapons, random),
            pity: nextFive,
            mechanism: "常规祈愿"
          };

          state.fivePity += 1;
          state.fourPity += 1;
        }

        return item;
      }

      function chronicledRecord(state, item) {
        state.total += 1;
        state.targetCyclePulls += 1;

        if (item.rarity === 5) {
          state.totalFive += 1;
          state.fivePitySum += item.pity;

          if (item.isTarget) {
            state.targetCount += 1;
            state.lastTargetPulls = state.targetCyclePulls;
            state.targetPullsSum += state.targetCyclePulls;
            state.targetCyclePulls = 0;
          } else {
            state.offTargetCount += 1;
          }
        } else if (item.rarity === 4) {
          state.totalFour += 1;
          state.fourPitySum += item.pity;
        } else {
          state.totalThree += 1;
        }
      }

      // Changing the target clears fate; pity counters are untouched.
      function chronicledSetTarget(state, name, type) {
        if (state.targetName !== name || state.targetType !== type) {
          state.targetName = name;
          state.targetType = type;
          state.fate = 0;
        }
      }
