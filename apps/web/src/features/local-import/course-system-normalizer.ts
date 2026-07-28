const confirmedCourseSystems = [
  "素质拓展必修课",
  "英语类",
  "军事体育类",
  "思想政治理论必修课",
  "数学物理化学",
  "计算机类",
  "学科基础课",
  "创新创业基础",
  "文化素质选修课",
  "文学艺术",
  "历史研究",
  "外国文化",
  "哲学方法",
  "社会分析",
  "科学探索",
  "专业基础课",
  "学科技术课",
  "教授开放研究课",
  "集中实践环节",
  "其他专业推荐选修课",
  "生物学模块",
  "专业核心课",
  "学术研究类课程组",
] as const;

const confirmedTruncatedSystems = new Map([
  ["专业核心", "专业核心课"],
  ["专业基础", "专业基础课"],
  ["学科技术", "学科技术课"],
]);


function systemKey(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[\s,，、。:：;；'"“”‘’·•]/gu, "")
    .toLocaleLowerCase("zh-CN");
}


function editDistance(left: string, right: string): number {
  const leftCharacters = [...left];
  const rightCharacters = [...right];
  let previous = Array.from(
    { length: rightCharacters.length + 1 },
    (_value, index) => index,
  );

  for (let leftIndex = 0; leftIndex < leftCharacters.length; leftIndex += 1) {
    const current = [leftIndex + 1];
    for (let rightIndex = 0; rightIndex < rightCharacters.length; rightIndex += 1) {
      current.push(Math.min(
        current[rightIndex] + 1,
        previous[rightIndex + 1] + 1,
        previous[rightIndex] +
          (leftCharacters[leftIndex] === rightCharacters[rightIndex] ? 0 : 1),
      ));
    }
    previous = current;
  }
  return previous[rightCharacters.length];
}


export function normalizeOcrCourseSystem(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const key = systemKey(value);
  if (!key) return value;

  const confirmedTruncatedSystem = confirmedTruncatedSystems.get(key);
  if (confirmedTruncatedSystem) return confirmedTruncatedSystem;

  const matches = confirmedCourseSystems
    .map((courseSystem) => ({
      courseSystem,
      distance: editDistance(key, systemKey(courseSystem)),
    }))
    .sort((left, right) =>
      left.distance - right.distance ||
      left.courseSystem.localeCompare(right.courseSystem, "zh-CN"),
    );
  const best = matches[0];
  const second = matches[1];
  const maximumDistance = [...key].length <= 4 ? 0 : [...key].length <= 8 ? 1 : 2;

  if (
    !best ||
    best.distance > maximumDistance ||
    (second && second.distance === best.distance)
  ) {
    return value;
  }
  return best.courseSystem;
}
