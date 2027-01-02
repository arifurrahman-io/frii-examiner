import React, { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  FaCheck,
  FaCheckCircle,
  FaClipboardCheck,
  FaClock,
  FaCog,
  FaEdit,
  FaPlus,
  FaPrint,
  FaSearch,
  FaSyncAlt,
  FaTimes,
  FaTrash,
  FaUserTie,
} from "react-icons/fa";
import {
  getBranches,
  getTeacherEvaluationMeta,
  getTeachersForEvaluation,
  saveTeacherEvaluation,
  updateTeacherEvaluationSettings,
} from "../api/apiService";
import { useAuth } from "../context/AuthContext";

const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = [CURRENT_YEAR - 1, CURRENT_YEAR, CURRENT_YEAR + 1];

const TERM_OPTIONS = [
  {
    value: "Half-Yearly",
    label: "অর্ধ-বার্ষিক ও প্রাক-নির্বাচনি",
    shortBn: "অর্ধ-বার্ষিক ও প্রাক-নির্বাচনি",
    dutyContextLabel: "অর্ধ-বার্ষিক ও প্রাক-নির্বাচনি (HY / Pre-Test)",
    qCodes: "Q-HY / Q-Pre-Test",
    eCodes: "E-HY / E-Pre-Test",
  },
  {
    value: "Annual",
    label: "বার্ষিক ও নির্বাচনি",
    shortBn: "বার্ষিক ও নির্বাচনি",
    dutyContextLabel: "বার্ষিক ও নির্বাচনি (Annual / Test)",
    qCodes: "Q-Annual / Q-Test",
    eCodes: "E-Annual / E-Test",
  },
];

const getTermMeta = (termValue) =>
  TERM_OPTIONS.find((t) => t.value === termValue) || TERM_OPTIONS[1];

const SHORT_CATEGORY_LABELS = {
  subject_teacher: "১. বিষয় শিক্ষক",
  exam_related: "২. পরীক্ষা সংক্রান্ত",
  behavioral: "৩. আচরণগত",
  other_duties: "৪. অন্যান্য দায়িত্ব",
  class_teacher: "৫. শ্রেণি শিক্ষক",
};

const BUTTON_CATEGORY_LABELS = {
  subject_teacher: "বিষয় শিক্ষক",
  exam_related: "পরীক্ষা সংক্রান্ত",
  behavioral: "আচরণগত",
  other_duties: "অন্যান্য দায়িত্ব",
  class_teacher: "শ্রেণি শিক্ষক (প্রযোজ্য ক্ষেত্রে)",
};

const getShortCategoryTitle = (cat, index) => {
  if (SHORT_CATEGORY_LABELS[cat.key]) return SHORT_CATEGORY_LABELS[cat.key];
  const raw = String(cat.titleBn || "").split("(")[0].trim();
  return raw || `বিভাগ ${index + 1}`;
};

const getCategoryButtonLabel = (cat, index) => {
  if (BUTTON_CATEGORY_LABELS[cat.key]) return BUTTON_CATEGORY_LABELS[cat.key];
  const cleaned = String(cat.titleBn || "")
    .replace(/^[০-৯0-9]+[.)]\s*/, "")
    .replace(/\s*হিসেবে মূল্যায়ন/g, "")
    .replace(/^সার্বিক\s+/, "")
    .trim();
  if (cleaned) return cleaned;
  return cat.optional
    ? `বিভাগ ${index + 1} (প্রযোজ্য ক্ষেত্রে)`
    : `বিভাগ ${index + 1}`;
};

const getEffectiveScale = (globalScale, category, criterion) => {
  if (criterion && Array.isArray(criterion.ratingScale) && criterion.ratingScale.length > 0) {
    return criterion.ratingScale;
  }
  if (category && Array.isArray(category.ratingScale) && category.ratingScale.length > 0) {
    return category.ratingScale;
  }
  return globalScale || [];
};

const isCriterionApplicableForTeacher = (crit, examDutySummary) => {
  const filter = crit?.dynamicDutyFilter || "none";
  if (filter === "none") return true;
  if (!examDutySummary) return false;
  if (filter === "question") return Boolean(examDutySummary.hasQuestionDuty);
  if (filter === "examiner") return Boolean(examDutySummary.hasExaminerDuty);
  if (filter === "scrutinizer") return Boolean(examDutySummary.hasScrutinizerDuty);
  return true;
};

const hasCategorySubSections = (cat) =>
  Boolean(cat && Array.isArray(cat.subSections) && cat.subSections.length > 0);

const getApplicableSubSectionInstancesForTeacher = (category, teacher) => {
  if (!hasCategorySubSections(category)) return [];
  const examDutySummary = teacher?.examDutySummary;
  const instances = [];
  for (const sub of category.subSections) {
    const filter = sub?.dynamicDutyFilter || "none";
    if (filter === "none") {
      instances.push({
        sub,
        assignmentId: "",
        dutyLabel: "",
        duty: null,
        instanceKey: sub.key,
      });
      continue;
    }
    if (!examDutySummary) continue;
    const duties =
      filter === "question"
        ? examDutySummary.questionDuties || []
        : filter === "examiner"
        ? examDutySummary.examinerDuties || []
        : filter === "scrutinizer"
        ? examDutySummary.scrutinizerDuties || []
        : [];
    duties.forEach((d, dIdx) => {
      const aid = String(d.assignmentId || `${d.type}_${dIdx}`);
      instances.push({
        sub,
        assignmentId: String(d.assignmentId || ""),
        dutyLabel: d.label || "",
        duty: d,
        instanceKey: `${sub.key}__${aid}`,
      });
    });
  }
  return instances;
};

const getSubCritMapKey = (instanceKey, critKey) =>
  `${instanceKey}__${critKey}`;

const getEffectiveScaleWithSub = (globalScale, category, subSection, criterion) => {
  if (criterion && Array.isArray(criterion.ratingScale) && criterion.ratingScale.length > 0) {
    return criterion.ratingScale;
  }
  if (subSection && Array.isArray(subSection.ratingScale) && subSection.ratingScale.length > 0) {
    return subSection.ratingScale;
  }
  return getEffectiveScale(globalScale, category, criterion);
};

const getApplicableCriteriaForTeacher = (category, teacher) => {
  if (!category) return [];
  if (hasCategorySubSections(category)) {
    return getApplicableSubSectionInstancesForTeacher(category, teacher).flatMap(
      (inst) =>
        (inst.sub.criteria || []).map((cr) => ({
          ...cr,
          _sub: inst.sub,
          _assignmentId: inst.assignmentId,
          _dutyLabel: inst.dutyLabel,
          _instanceKey: inst.instanceKey,
          _mapKey: getSubCritMapKey(inst.instanceKey, cr.key),
        }))
    );
  }
  if (!Array.isArray(category.criteria)) return [];
  return category.criteria.filter((cr) =>
    isCriterionApplicableForTeacher(cr, teacher?.examDutySummary)
  );
};

const getDutiesForCriterion = (crit, examDutySummary) => {
  if (!examDutySummary || !crit) return [];
  const filter = crit.dynamicDutyFilter || "none";
  if (filter === "question") return examDutySummary.questionDuties || [];
  if (filter === "examiner") return examDutySummary.examinerDuties || [];
  if (filter === "scrutinizer") return examDutySummary.scrutinizerDuties || [];
  return [];
};

const getEffectiveInputType = (category, criterion) => {
  if (category?.evaluationMode === "scale") return "scale";
  if (category?.evaluationMode === "text") return "text";
  return criterion?.inputType || "scale";
};

const areAllCriteriaScalesIdentical = (globalScale, category, criteriaList) => {
  const list = criteriaList || category?.criteria || [];
  if (!category || !Array.isArray(list) || list.length === 0) {
    return true;
  }
  const firstSig = JSON.stringify(
    getEffectiveScale(globalScale, category, list[0]).map((s) => ({
      v: Number(s.value),
      l: String(s.label || "").trim(),
    }))
  );
  return list.every(
    (cr) =>
      JSON.stringify(
        getEffectiveScale(globalScale, category, cr).map((s) => ({
          v: Number(s.value),
          l: String(s.label || "").trim(),
        }))
      ) === firstSig
  );
};

const getTeacherCategoryStats = (evaluation, cat, maxScaleVal) => {
  if (!evaluation) return null;
  const catRatings = Array.isArray(evaluation.ratings)
    ? evaluation.ratings.filter((r) => r.categoryKey === cat.key)
    : [];
  const catSubResponses = Array.isArray(evaluation.subSectionResponses)
    ? evaluation.subSectionResponses.filter(
        (sr) =>
          sr.categoryKey === cat.key &&
          ((sr.scriptCount !== null && sr.scriptCount !== undefined) ||
            Boolean(sr.remarks))
      )
    : [];
  if (catRatings.length === 0 && catSubResponses.length === 0) return null;

  const summaryFromDoc = (evaluation.categoryEvaluations || []).find(
    (ce) => ce.categoryKey === cat.key
  );
  if (summaryFromDoc) {
    return {
      ...summaryFromDoc,
      answeredCount: catRatings.length,
      isTextOnly: summaryFromDoc.maxScore === 0,
      commentCount:
        catRatings.filter((r) => Boolean(r.textValue)).length +
        catSubResponses.filter((sr) => Boolean(sr.remarks)).length,
    };
  }

  const scoredRatings = catRatings.filter(
    (r) => r.inputType !== "text" && Number(r.rating) > 0
  );
  const totalScore = scoredRatings.reduce(
    (sum, r) => sum + Number(r.rating || 0),
    0
  );
  const maxScore = scoredRatings.length * maxScaleVal;
  const percentage =
    maxScore > 0 ? Math.round((totalScore / maxScore) * 1000) / 10 : 0;

  return {
    categoryKey: cat.key,
    totalScore,
    maxScore,
    percentage,
    isTextOnly: maxScore === 0,
    commentCount: catRatings.filter((r) => Boolean(r.textValue)).length,
    remarks: "",
  };
};

const TeacherEvaluationPage = () => {
  const { user } = useAuth();
  const [meta, setMeta] = useState({
    activeYear: CURRENT_YEAR,
    activeTerm: "Annual",
    ratingScale: [],
    categories: [],
  });
  const [branches, setBranches] = useState([]);
  const [year, setYear] = useState(CURRENT_YEAR);
  const [term, setTerm] = useState("Annual");
  const [campusId, setCampusId] = useState("all");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [activeCategoryTab, setActiveCategoryTab] = useState("all");
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(false);

  // Single-Category Evaluation Modal state
  const [selectedTeacher, setSelectedTeacher] = useState(null);
  const [selectedCategoryKey, setSelectedCategoryKey] = useState(null);
  const [notApplicable, setNotApplicable] = useState(false);
  const [ratingsMap, setRatingsMap] = useState({});
  const [textValuesMap, setTextValuesMap] = useState({});
  const [subResponsesMap, setSubResponsesMap] = useState({});
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);

  // Settings Modal state (Super Admin)
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [editActiveYear, setEditActiveYear] = useState(CURRENT_YEAR);
  const [editActiveTerm, setEditActiveTerm] = useState("Annual");
  const [editScale, setEditScale] = useState([]);
  const [editCategories, setEditCategories] = useState([]);
  const [savingSettings, setSavingSettings] = useState(false);

  const isAdmin = user?.role === "admin";
  const isSchoolWide = ["admin", "head_teacher"].includes(user?.role);

  useEffect(() => {
    const init = async () => {
      try {
        const [metaRes, branchRes] = await Promise.all([
          getTeacherEvaluationMeta(),
          getBranches(),
        ]);
        if (metaRes.data?.success) {
          const serverYear = Number(metaRes.data.activeYear) || CURRENT_YEAR;
          const serverTerm = metaRes.data.activeTerm || "Annual";
          setMeta({
            activeYear: serverYear,
            activeTerm: serverTerm,
            ratingScale: metaRes.data.ratingScale || [],
            categories: metaRes.data.categories || [],
          });
          setYear(serverYear);
          setTerm(serverTerm);
        }
        const allBranches = branchRes.data?.data || branchRes.data || [];
        if (Array.isArray(allBranches)) {
          if (isSchoolWide) {
            setBranches(allBranches);
          } else if (user?.role === "coordinator" || user?.role === "executive") {
            const allowed = (user.campuses || []).map((c) => String(c._id || c));
            setBranches(allBranches.filter((b) => allowed.includes(String(b._id))));
          } else if (user?.role === "incharge" && user?.campus) {
            const cId = String(user.campus._id || user.campus);
            setBranches(allBranches.filter((b) => String(b._id) === cId));
            setCampusId(cId);
          }
        }
      } catch {
        toast.error("মূল্যায়নের তথ্য লোড করতে সমস্যা হয়েছে");
      }
    };
    init();
  }, [isSchoolWide, user]);

  const fetchTeachers = useCallback(async () => {
    setLoading(true);
    try {
      const params = { year, term };
      if (campusId && campusId !== "all") params.campusId = campusId;
      const res = await getTeachersForEvaluation(params);
      if (res.data?.success) {
        setTeachers(res.data.data || []);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "শিক্ষক তালিকা লোড করা যায়নি");
    } finally {
      setLoading(false);
    }
  }, [year, term, campusId]);

  useEffect(() => {
    fetchTeachers();
  }, [fetchTeachers]);

  const maxScaleVal = useMemo(() => {
    return meta.ratingScale.length > 0
      ? Math.max(...meta.ratingScale.map((s) => Number(s.value) || 0), 5)
      : 5;
  }, [meta.ratingScale]);

  const activeCategories = useMemo(
    () => meta.categories.filter((c) => c.isEnabled !== false),
    [meta.categories]
  );

  const mandatoryCategories = useMemo(
    () => activeCategories.filter((c) => !c.optional),
    [activeCategories]
  );

  const isTeacherFullyEvaluated = useCallback(
    (teacher) => {
      const ev = teacher.evaluation;
      if (!ev) return false;
      if (mandatoryCategories.length === 0) return (ev.ratings || []).length > 0;
      return mandatoryCategories.every((cat) => {
        const applicable = getApplicableCriteriaForTeacher(cat, teacher);
        if (applicable.length === 0) return true;
        return Boolean(getTeacherCategoryStats(ev, cat, maxScaleVal));
      });
    },
    [mandatoryCategories, maxScaleVal]
  );

  const isTeacherCategoryEvaluated = useCallback(
    (teacher, catKey) => {
      const cat = meta.categories.find((c) => c.key === catKey);
      if (!cat) return false;
      const applicable = getApplicableCriteriaForTeacher(cat, teacher);
      if (applicable.length === 0) return false;
      return Boolean(getTeacherCategoryStats(teacher.evaluation, cat, maxScaleVal));
    },
    [meta.categories, maxScaleVal]
  );

  const filteredTeachers = useMemo(() => {
    return teachers.filter((t) => {
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const match =
          t.name?.toLowerCase().includes(q) ||
          t.teacherId?.toLowerCase().includes(q) ||
          t.designation?.toLowerCase().includes(q);
        if (!match) return false;
      }

      const completed =
        activeCategoryTab === "all"
          ? isTeacherFullyEvaluated(t)
          : isTeacherCategoryEvaluated(t, activeCategoryTab);

      if (statusFilter === "evaluated" && !completed) return false;
      if (statusFilter === "pending" && completed) return false;
      return true;
    });
  }, [
    teachers,
    search,
    statusFilter,
    activeCategoryTab,
    isTeacherFullyEvaluated,
    isTeacherCategoryEvaluated,
  ]);

  const summary = useMemo(() => {
    const total = teachers.length;
    if (activeCategoryTab === "all") {
      const evaluatedList = teachers.filter((t) => isTeacherFullyEvaluated(t));
      const anyEvaluated = teachers.filter(
        (t) => t.evaluation && (t.evaluation.ratings || []).length > 0
      );
      const evaluated = evaluatedList.length;
      const pending = total - evaluated;
      const avgPct =
        anyEvaluated.length > 0
          ? (
              anyEvaluated.reduce(
                (acc, t) => acc + (t.evaluation?.percentage || 0),
                0
              ) / anyEvaluated.length
            ).toFixed(1)
          : "0.0";
      return { total, evaluated, pending, avgPct };
    }

    const cat = meta.categories.find((c) => c.key === activeCategoryTab);
    const eligibleTeachersForCat = cat
      ? teachers.filter((t) => getApplicableCriteriaForTeacher(cat, t).length > 0)
      : teachers;
    const catEvaluatedList = cat
      ? eligibleTeachersForCat
          .map((t) => getTeacherCategoryStats(t.evaluation, cat, maxScaleVal))
          .filter(Boolean)
      : [];
    const eligibleTotal = eligibleTeachersForCat.length;
    const evaluated = catEvaluatedList.length;
    const pending = Math.max(eligibleTotal - evaluated, 0);
    const avgPct =
      evaluated > 0
        ? (
            catEvaluatedList.reduce((acc, s) => acc + (s.percentage || 0), 0) /
            evaluated
          ).toFixed(1)
        : "0.0";
    return { total: eligibleTotal, evaluated, pending, avgPct };
  }, [
    teachers,
    activeCategoryTab,
    meta.categories,
    maxScaleVal,
    isTeacherFullyEvaluated,
  ]);

  const selectedCategory = useMemo(
    () => meta.categories.find((c) => c.key === selectedCategoryKey) || null,
    [meta.categories, selectedCategoryKey]
  );

  const activeModalSubInstances = useMemo(() => {
    if (!selectedCategory || !selectedTeacher) return [];
    return getApplicableSubSectionInstancesForTeacher(
      selectedCategory,
      selectedTeacher
    );
  }, [selectedCategory, selectedTeacher]);

  const activeModalCriteria = useMemo(() => {
    if (!selectedCategory || !selectedTeacher) return [];
    return getApplicableCriteriaForTeacher(selectedCategory, selectedTeacher);
  }, [selectedCategory, selectedTeacher]);

  // Open separate evaluation form for a specific category ONLY
  const openCategoryEvaluationModal = (teacher, categoryKey) => {
    const cat = meta.categories.find((c) => c.key === categoryKey);
    if (!cat) return;

    setSelectedTeacher(teacher);
    setSelectedCategoryKey(categoryKey);

    const ev = teacher.evaluation;
    const catRatings = (ev?.ratings || []).filter(
      (r) => r.categoryKey === categoryKey
    );
    const catSummary = (ev?.categoryEvaluations || []).find(
      (ce) => ce.categoryKey === categoryKey
    );

    const map = {};
    const tMap = {};
    const hasSubSecs = hasCategorySubSections(cat);
    const subInstances = hasSubSecs
      ? getApplicableSubSectionInstancesForTeacher(cat, teacher)
      : [];

    catRatings.forEach((r) => {
      let targetKey = r.criterionKey;
      if (hasSubSecs) {
        const matchedInst =
          subInstances.find(
            (inst) =>
              inst.sub.key === r.subSectionKey &&
              inst.assignmentId === String(r.assignmentId || "")
          ) ||
          (!r.assignmentId
            ? subInstances.find((inst) => inst.sub.key === r.subSectionKey)
            : null);
        if (matchedInst) {
          targetKey = getSubCritMapKey(matchedInst.instanceKey, r.criterionKey);
        }
      }
      if (r.rating !== null && r.rating !== undefined && r.rating !== "") {
        map[targetKey] = Number(r.rating);
      }
      if (r.textValue) {
        tMap[targetKey] = r.textValue;
      }
    });

    const sMap = {};
    (ev?.subSectionResponses || [])
      .filter((sr) => sr.categoryKey === categoryKey)
      .forEach((sr) => {
        const matchedInst =
          subInstances.find(
            (inst) =>
              inst.sub.key === sr.subSectionKey &&
              inst.assignmentId === String(sr.assignmentId || "")
          ) ||
          (!sr.assignmentId
            ? subInstances.find((inst) => inst.sub.key === sr.subSectionKey)
            : null);
        const key = matchedInst ? matchedInst.instanceKey : sr.subSectionKey;
        sMap[key] = {
          scriptCount:
            sr.scriptCount !== null && sr.scriptCount !== undefined
              ? String(sr.scriptCount)
              : "",
          remarks: sr.remarks || "",
        };
      });

    setRatingsMap(map);
    setTextValuesMap(tMap);
    setSubResponsesMap(sMap);
    setNotApplicable(false);
    setRemarks(
      catSummary?.remarks !== undefined
        ? catSummary.remarks
        : catRatings.length > 0
        ? ev?.remarks || ""
        : ""
    );
  };

  const closeModal = () => {
    setSelectedTeacher(null);
    setSelectedCategoryKey(null);
    setNotApplicable(false);
    setRatingsMap({});
    setTextValuesMap({});
    setSubResponsesMap({});
    setRemarks("");
  };

  const handleRatingChange = (criterionKey, value) => {
    setRatingsMap((prev) => ({
      ...prev,
      [criterionKey]: value,
    }));
  };

  const liveStats = useMemo(() => {
    if (!selectedCategory || (selectedCategory.optional && notApplicable)) {
      return {
        requiredCount: 0,
        filledCount: 0,
        totalScore: 0,
        maxScore: 0,
        percentage: 0,
      };
    }

    let requiredCount = 0;
    let filledCount = 0;
    let totalScore = 0;
    let maxScore = 0;

    activeModalCriteria.forEach((crit) => {
      requiredCount += 1;
      const isSub = Boolean(crit._sub);
      const mapKey = isSub ? crit._mapKey : crit.key;
      const effType = isSub
        ? crit.inputType || "scale"
        : getEffectiveInputType(selectedCategory, crit);
      if (effType === "text") {
        const txt = String(textValuesMap[mapKey] || "").trim();
        if (txt) filledCount += 1;
        return;
      }
      const effScale = isSub
        ? getEffectiveScaleWithSub(
            meta.ratingScale,
            selectedCategory,
            crit._sub,
            crit
          )
        : getEffectiveScale(meta.ratingScale, selectedCategory, crit);
      const critMax =
        effScale.length > 0
          ? Math.max(...effScale.map((s) => Number(s.value) || 0), 1)
          : maxScaleVal;
      maxScore += critMax;
      const val = ratingsMap[mapKey];
      const hasValue = val !== null && val !== undefined && val !== "";
      if (hasValue) {
        totalScore += Number(val);
        if (effType === "scale_with_text") {
          const txt = String(textValuesMap[mapKey] || "").trim();
          if (txt) filledCount += 1;
        } else {
          filledCount += 1;
        }
      }
    });

    const percentage =
      maxScore > 0 ? Math.round((totalScore / maxScore) * 1000) / 10 : 0;

    return { requiredCount, filledCount, totalScore, maxScore, percentage };
  }, [
    selectedCategory,
    activeModalCriteria,
    notApplicable,
    ratingsMap,
    textValuesMap,
    meta.ratingScale,
    maxScaleVal,
  ]);

  const handleSaveCategory = async () => {
    if (!selectedTeacher || !selectedCategory) return;

    const isSkippingOptional = selectedCategory.optional && notApplicable;

    if (!isSkippingOptional && activeModalCriteria.length === 0) {
      toast.error("এই টার্মে উক্ত শিক্ষকের কোনো পরীক্ষা সংক্রান্ত দায়িত্ব নেই");
      return;
    }

    const ratingsPayload = isSkippingOptional
      ? []
      : activeModalCriteria
          .map((crit) => {
            const isSub = Boolean(crit._sub);
            const mapKey = isSub ? crit._mapKey : crit.key;
            const baseMeta = isSub
              ? {
                  criterionKey: crit.key,
                  subSectionKey: crit._sub.key,
                  assignmentId: crit._assignmentId || "",
                  dutyLabel: crit._dutyLabel || "",
                }
              : { criterionKey: crit.key };
            const effType = isSub
              ? crit.inputType || "scale"
              : getEffectiveInputType(selectedCategory, crit);
            if (effType === "text") {
              const txt = String(textValuesMap[mapKey] || "").trim();
              return txt ? { ...baseMeta, textValue: txt } : null;
            }
            const rVal = ratingsMap[mapKey];
            const hasRating = rVal !== null && rVal !== undefined && rVal !== "";
            if (effType === "scale_with_text") {
              const txt = String(textValuesMap[mapKey] || "").trim();
              return hasRating && txt
                ? { ...baseMeta, rating: rVal, textValue: txt }
                : null;
            }
            return hasRating ? { ...baseMeta, rating: rVal } : null;
          })
          .filter(Boolean);

    const subSectionResponsesPayload =
      !isSkippingOptional && hasCategorySubSections(selectedCategory)
        ? activeModalSubInstances.map((inst) => {
            const resp = subResponsesMap[inst.instanceKey] || {};
            return {
              subSectionKey: inst.sub.key,
              assignmentId: inst.assignmentId || "",
              dutyLabel: inst.dutyLabel || "",
              scriptCount:
                inst.sub.hasScriptCount &&
                resp.scriptCount !== "" &&
                resp.scriptCount !== undefined
                  ? Number(resp.scriptCount)
                  : null,
              remarks: String(resp.remarks || "").trim(),
            };
          })
        : [];

    const hasAnySubInput = subSectionResponsesPayload.some(
      (sr) => sr.scriptCount !== null || Boolean(sr.remarks)
    );
    if (
      !isSkippingOptional &&
      ratingsPayload.length === 0 &&
      !hasAnySubInput &&
      !String(remarks || "").trim()
    ) {
      toast.error(
        "সংরক্ষণের জন্য অন্তত একটি মানদণ্ড, খাতার সংখ্যা বা মন্তব্য প্রদান করুন"
      );
      return;
    }

    setSaving(true);
    try {
      const res = await saveTeacherEvaluation({
        teacherId: selectedTeacher._id,
        year,
        term,
        categoryKey: selectedCategory.key,
        notApplicable: isSkippingOptional,
        ratings: ratingsPayload,
        subSectionResponses: subSectionResponsesPayload,
        remarks,
      });
      if (res.data?.success) {
        toast.success(res.data.message || "মূল্যায়ন সফলভাবে সংরক্ষণ করা হয়েছে");
        closeModal();
        fetchTeachers();
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "সংরক্ষণ করতে সমস্যা হয়েছে");
    } finally {
      setSaving(false);
    }
  };

  const openSettingsModal = () => {
    setEditActiveYear(Number(meta.activeYear) || year);
    setEditActiveTerm(meta.activeTerm || term);
    setEditScale(meta.ratingScale.map((s) => ({ ...s })));
    setEditCategories(
      meta.categories.map((c) => ({
        ...c,
        criteria: (c.criteria || []).map((cr) => ({ ...cr })),
        subSections: Array.isArray(c.subSections)
          ? c.subSections.map((sub) => ({
              ...sub,
              ratingScale: Array.isArray(sub.ratingScale)
                ? sub.ratingScale.map((s) => ({ ...s }))
                : undefined,
              criteria: (sub.criteria || []).map((cr) => ({ ...cr })),
            }))
          : undefined,
      }))
    );
    setShowSettingsModal(true);
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const res = await updateTeacherEvaluationSettings({
        activeYear: Number(editActiveYear) || CURRENT_YEAR,
        activeTerm: editActiveTerm,
        ratingScale: editScale,
        categories: editCategories,
      });
      if (res.data?.success) {
        const nextCats = res.data.categories || [];
        const nextActiveYear = Number(res.data.activeYear) || Number(editActiveYear) || CURRENT_YEAR;
        const nextActiveTerm = res.data.activeTerm || editActiveTerm;
        setMeta({
          activeYear: nextActiveYear,
          activeTerm: nextActiveTerm,
          ratingScale: res.data.ratingScale || [],
          categories: nextCats,
        });
        setYear(nextActiveYear);
        setTerm(nextActiveTerm);
        if (
          activeCategoryTab !== "all" &&
          !nextCats.some((c) => c.key === activeCategoryTab && c.isEnabled !== false)
        ) {
          setActiveCategoryTab("all");
        }
        toast.success("মূল্যায়ন বছর, টার্ম ও মানদণ্ড সফলভাবে সংরক্ষণ করা হয়েছে");
        setShowSettingsModal(false);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "সেটিংস সংরক্ষণ করা যায়নি");
    } finally {
      setSavingSettings(false);
    }
  };

  const handlePrintReport = () => {
    window.requestAnimationFrame(() => window.print());
  };

  const selectedBranchName = useMemo(() => {
    if (campusId === "all") return "সকল শিফট";
    return (
      branches.find((b) => String(b._id) === String(campusId))?.name ||
      "নির্বাচিত শিফট"
    );
  }, [campusId, branches]);

  const activeTabCategoryObj = useMemo(
    () => activeCategories.find((c) => c.key === activeCategoryTab) || null,
    [activeCategories, activeCategoryTab]
  );

  return (
    <div className="p-3 sm:p-4 md:p-6 max-w-7xl mx-auto space-y-4 sm:space-y-5">
      {/* Header */}
      <div className="print:hidden flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-4 sm:p-5 rounded-xl shadow-sm border border-gray-100">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-800 flex items-center gap-2">
            <FaClipboardCheck className="text-indigo-600 shrink-0" />
            <span>শিক্ষক মূল্যায়ন</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {user?.role === "admin" && (
            <button
              onClick={openSettingsModal}
              className="flex-1 sm:flex-initial justify-center min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 bg-amber-50 text-amber-700 border border-amber-200 rounded-lg hover:bg-amber-100 transition text-xs sm:text-sm font-medium"
            >
              <FaCog />
              মানদণ্ড সেটিংস
            </button>
          )}
          <button
            onClick={handlePrintReport}
            className="flex-1 sm:flex-initial justify-center min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition text-xs sm:text-sm font-medium"
          >
            <FaPrint />
            রিপোর্ট প্রিন্ট / PDF
          </button>
          <button
            onClick={fetchTeachers}
            disabled={loading}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2 bg-indigo-50 text-indigo-700 rounded-lg hover:bg-indigo-100 transition text-xs sm:text-sm font-medium"
          >
            <FaSyncAlt className={loading ? "animate-spin" : ""} />
            রিফ্রেশ
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="print:hidden bg-white p-4 sm:p-5 rounded-xl shadow-sm border border-gray-200/80 space-y-3.5">
        {!isAdmin && (
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-100">
            <span className="text-xs font-semibold text-gray-500">
              সক্রিয় মূল্যায়ন সেশন
            </span>
            <div className="inline-flex flex-wrap items-center gap-2">
              <span
                style={{
                  backgroundColor: "#eff6ff",
                  border: "1px solid #bfdbfe",
                  color: "#1e40af",
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
              >
                বছর: {meta.activeYear}
              </span>
              <span
                style={{
                  backgroundColor: "#f0fdf4",
                  border: "1px solid #86efac",
                  color: "#166534",
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold"
              >
                টার্ম: {getTermMeta(meta.activeTerm).label}
              </span>
            </div>
          </div>
        )}

        <div
          className={`grid grid-cols-1 sm:grid-cols-2 gap-3 ${
            isAdmin
              ? "lg:grid-cols-[115px_1.5fr_1fr_0.9fr_1.15fr]"
              : "lg:grid-cols-3"
          }`}
        >
          {isAdmin && (
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                বছর
              </label>
              <select
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="w-full h-[44px] border border-gray-300 rounded-lg px-3 text-sm font-medium text-gray-800 bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              >
                {[...new Set([...YEAR_OPTIONS, year, meta.activeYear])]
                  .filter(Boolean)
                  .sort((a, b) => a - b)
                  .map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {isAdmin && (
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1.5">
                টার্ম
              </label>
              <select
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                className="w-full h-[44px] border border-gray-300 rounded-lg px-3 text-sm font-medium text-gray-800 bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              >
                {TERM_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">
              শিফট / ক্যাম্পাস
            </label>
            <select
              value={campusId}
              onChange={(e) => setCampusId(e.target.value)}
              disabled={user?.role === "incharge"}
              className="w-full h-[44px] border border-gray-300 rounded-lg px-3 text-sm font-medium text-gray-800 bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none disabled:bg-gray-50 disabled:text-gray-600"
            >
              {user?.role !== "incharge" && <option value="all">সকল শিফট</option>}
              {branches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">
              অবস্থা
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full h-[44px] border border-gray-300 rounded-lg px-3 text-sm font-medium text-gray-800 bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            >
              <option value="all">সকল</option>
              <option value="evaluated">মূল্যায়ন সম্পন্ন</option>
              <option value="pending">মূল্যায়ন বাকি</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1.5">
              অনুসন্ধান
            </label>
            <div className="relative">
              <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="নাম বা আইডি..."
                className="w-full h-[44px] border border-gray-300 rounded-lg pl-9 pr-3 text-sm font-medium text-gray-800 bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Teacher Cards (< md) */}
      <div className="print:hidden md:hidden space-y-3">
        {loading ? (
          <div className="bg-white rounded-xl p-8 text-center text-gray-500 border border-gray-100">
            লোড হচ্ছে...
          </div>
        ) : filteredTeachers.length === 0 ? (
          <div className="bg-white rounded-xl p-8 text-center text-gray-500 border border-gray-100">
            কোনো শিক্ষক পাওয়া যায়নি
          </div>
        ) : (
          filteredTeachers.map((t, idx) => {
            const ev = t.evaluation;
            return (
              <div
                key={t._id}
                className="bg-white rounded-xl p-4 shadow-sm border border-gray-100 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs text-gray-400 font-medium">#{idx + 1}</div>
                    <div className="font-bold text-gray-800 flex items-center gap-1.5 truncate">
                      <FaUserTie className="text-indigo-400 shrink-0" />
                      <span className="truncate">{t.name}</span>
                    </div>
                    <div className="text-xs text-gray-500 mt-0.5">
                      {t.teacherId} {t.designation ? `• ${t.designation}` : ""}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="inline-block px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700">
                      {t.campus?.name || "-"}
                    </span>
                    {ev && ev.maxScore > 0 && (
                      <div className="text-xs font-bold text-indigo-700 mt-1">
                        মোট: {ev.totalScore}/{ev.maxScore} ({ev.percentage}%)
                      </div>
                    )}
                  </div>
                </div>

                {/* Separate Category Action Buttons */}
                <div className="pt-2 border-t border-gray-100 space-y-1.5">
                  <div className="text-[11px] font-semibold text-gray-500">
                    মূল্যায়নের বিষয়
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(activeTabCategoryObj ? [activeTabCategoryObj] : activeCategories).length === 0 ? (
                      <div className="col-span-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        বর্তমানে কোনো মূল্যায়ন বিভাগ চালু নেই
                      </div>
                    ) : (
                      (activeTabCategoryObj ? [activeTabCategoryObj] : activeCategories).map(
                        (cat, cIdx) => {
                        const catStat = getTeacherCategoryStats(ev, cat, maxScaleVal);
                        const hasDynamic =
                          hasCategorySubSections(cat) ||
                          (cat.criteria || []).some(
                            (cr) => cr.dynamicDutyFilter && cr.dynamicDutyFilter !== "none"
                          );
                        const applicableCriteria = getApplicableCriteriaForTeacher(cat, t);
                        const isPartialCat =
                          Boolean(catStat) &&
                          applicableCriteria.length > 0 &&
                          (catStat.answeredCount || 0) < applicableCriteria.length;
                        const isNoDutyNA = hasDynamic && applicableCriteria.length === 0 && !catStat;
                        const qCount = t.examDutySummary?.questionDuties?.length || 0;
                        const eCount = t.examDutySummary?.examinerDuties?.length || 0;

                        return (
                          <button
                            key={cat.key}
                            type="button"
                            onClick={() => openCategoryEvaluationModal(t, cat.key)}
                            style={
                              isPartialCat
                                ? {
                                    backgroundColor: "#fef3c7",
                                    borderColor: "#d97706",
                                    color: "#92400e",
                                  }
                                : catStat
                                ? {
                                    backgroundColor: "#dcfce7",
                                    borderColor: "#16a34a",
                                    color: "#14532d",
                                  }
                                : isNoDutyNA
                                ? {
                                    backgroundColor: "#f8fafc",
                                    borderColor: "#e2e8f0",
                                    color: "#94a3b8",
                                  }
                                : undefined
                            }
                            className={`px-2.5 py-2 rounded-lg border text-left text-[11px] sm:text-xs font-semibold flex items-center justify-between gap-1.5 transition ${
                              catStat
                                ? "shadow-xs"
                                : isNoDutyNA
                                ? "opacity-80"
                                : cat.optional
                                ? "bg-gray-50 border-gray-200 text-gray-700 hover:bg-indigo-50"
                                : "bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700"
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              {isPartialCat ? (
                                <span
                                  className="shrink-0 inline-grid h-4 w-4 place-items-center rounded-full text-white"
                                  style={{ backgroundColor: "#d97706" }}
                                  title="আংশিক সম্পন্ন"
                                >
                                  <FaClock size={8} />
                                </span>
                              ) : catStat ? (
                                <span
                                  className="shrink-0 inline-grid h-4 w-4 place-items-center rounded-full text-white"
                                  style={{ backgroundColor: "#16a34a" }}
                                  title="মূল্যায়ন সম্পন্ন"
                                >
                                  <FaCheck size={8} />
                                </span>
                              ) : !isNoDutyNA ? (
                                <FaEdit className="shrink-0 opacity-85" size={10} />
                              ) : null}
                              <span className="truncate">
                                {getCategoryButtonLabel(cat, cIdx)}
                              </span>
                            </span>
                            {isPartialCat ? (
                              <span
                                className="shrink-0 px-1 py-0.5 rounded text-[10px] font-bold"
                                style={{
                                  backgroundColor: "#ffffff",
                                  color: "#b45309",
                                  border: "1px solid #fcd34d",
                                }}
                              >
                                {catStat.answeredCount || 0}/{applicableCriteria.length}
                              </span>
                            ) : catStat ? (
                              <span
                                className="shrink-0 px-1 py-0.5 rounded text-[10px] font-bold"
                                style={{
                                  backgroundColor: "#ffffff",
                                  color: "#15803d",
                                  border: "1px solid #86efac",
                                }}
                              >
                                {catStat.maxScore > 0
                                  ? `${catStat.totalScore}/${catStat.maxScore}`
                                  : "মন্তব্য"}
                              </span>
                            ) : isNoDutyNA ? (
                              <span className="shrink-0 text-[9px] font-medium px-1 py-0.5 rounded bg-slate-100 text-slate-500">
                                দায়িত্ব নেই
                              </span>
                            ) : hasDynamic && (qCount > 0 || eCount > 0) ? (
                              <span className="shrink-0 inline-flex items-center gap-0.5 text-[9px] font-bold px-1 py-0.5 rounded bg-white/20 text-white">
                                {qCount > 0 && `Q:${qCount}`}
                                {qCount > 0 && eCount > 0 && " "}
                                {eCount > 0 && `E:${eCount}`}
                              </span>
                            ) : null}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop & Tablet Teachers Table (>= md) */}
      <div className="print:hidden hidden md:block bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200 text-xs font-semibold text-gray-600">
                <th className="py-3 px-3">#</th>
                <th className="py-3 px-3">শিক্ষকের নাম ও আইডি</th>
                <th className="py-3 px-3">শিফট</th>
                {activeTabCategoryObj ? (
                  <>
                    <th className="py-3 px-3 text-center">
                      {activeTabCategoryObj.titleBn}
                    </th>
                    <th className="py-3 px-3 text-center">শতকরা (%)</th>
                    <th className="py-3 px-3 text-right">পৃথক মূল্যায়ন অ্যাকশন</th>
                  </>
                ) : (
                  <>
                    <th className="py-3 px-3 text-center">মূল্যায়নের বিষয়</th>
                    <th className="py-3 px-3 text-center">সার্বিক স্কোর</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-gray-500">
                    লোড হচ্ছে...
                  </td>
                </tr>
              ) : filteredTeachers.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-gray-500">
                    কোনো শিক্ষক পাওয়া যায়নি
                  </td>
                </tr>
              ) : (
                filteredTeachers.map((t, idx) => {
                  const ev = t.evaluation;

                  if (activeTabCategoryObj) {
                    const catStat = getTeacherCategoryStats(
                      ev,
                      activeTabCategoryObj,
                      maxScaleVal
                    );
                    const tabHasDynamic = (activeTabCategoryObj.criteria || []).some(
                      (cr) => cr.dynamicDutyFilter && cr.dynamicDutyFilter !== "none"
                    );
                    const tabApplicable = getApplicableCriteriaForTeacher(
                      activeTabCategoryObj,
                      t
                    );
                    const isTabNoDutyNA =
                      tabHasDynamic && tabApplicable.length === 0 && !catStat;
                    const qDuties = t.examDutySummary?.questionDuties || [];
                    const eDuties = t.examDutySummary?.examinerDuties || [];

                    return (
                      <tr key={t._id} className="hover:bg-gray-50 transition">
                        <td className="py-3 px-3 text-gray-500">{idx + 1}</td>
                        <td className="py-3 px-3">
                          <div className="font-semibold text-gray-800 flex items-center gap-2">
                            <FaUserTie className="text-indigo-400 shrink-0" />
                            <span>{t.name}</span>
                          </div>
                          <div className="text-xs text-gray-500">
                            {t.teacherId} {t.designation ? `• ${t.designation}` : ""}
                          </div>
                          {tabHasDynamic && (qDuties.length > 0 || eDuties.length > 0) && (
                            <div className="flex flex-wrap gap-1 mt-1">
                              {qDuties.map((d, dIdx) => (
                                <span
                                  key={`q_${dIdx}`}
                                  style={{
                                    backgroundColor: "#eff6ff",
                                    color: "#1d4ed8",
                                    border: "1px solid #bfdbfe",
                                  }}
                                  className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold"
                                >
                                  {d.label}
                                </span>
                              ))}
                              {eDuties.map((d, dIdx) => (
                                <span
                                  key={`e_${dIdx}`}
                                  style={{
                                    backgroundColor: "#faf5ff",
                                    color: "#7e22ce",
                                    border: "1px solid #e9d5ff",
                                  }}
                                  className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold"
                                >
                                  {d.label}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 whitespace-nowrap">
                            {t.campus?.name || "-"}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center">
                          {catStat ? (
                            <span
                              style={{
                                backgroundColor: "#dcfce7",
                                color: "#15803d",
                                border: "1px solid #86efac",
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold"
                            >
                              <FaCheckCircle />
                              {catStat.maxScore > 0
                                ? `${catStat.totalScore} / ${catStat.maxScore}`
                                : "মন্তব্য সম্পন্ন"}
                            </span>
                          ) : isTabNoDutyNA ? (
                            <span
                              style={{
                                backgroundColor: "#f1f5f9",
                                color: "#64748b",
                                border: "1px solid #cbd5e1",
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium"
                            >
                              প্রযোজ্য নয় (দায়িত্ব নেই)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700">
                              <FaClock />
                              {activeTabCategoryObj.optional ? "দেওয়া হয়নি / প্রযোজ্য নয়" : "বাকি"}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center font-semibold text-indigo-700">
                          {catStat
                            ? catStat.maxScore > 0
                              ? `${catStat.percentage}%`
                              : "মন্তব্য"
                            : "-"}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              openCategoryEvaluationModal(t, activeTabCategoryObj.key)
                            }
                            style={
                              isTabNoDutyNA
                                ? {
                                    backgroundColor: "#f8fafc",
                                    color: "#64748b",
                                    border: "1px solid #e2e8f0",
                                  }
                                : undefined
                            }
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
                              catStat
                                ? "bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                                : isTabNoDutyNA
                                ? "hover:bg-slate-100"
                                : "bg-indigo-600 text-white hover:bg-indigo-700"
                            }`}
                          >
                            {!isTabNoDutyNA && <FaEdit />}
                            {catStat
                              ? "সম্পাদনা করুন"
                              : isTabNoDutyNA
                              ? "দায়িত্ব দেখুন"
                              : "মূল্যায়ন করুন"}
                          </button>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr key={t._id} className="hover:bg-gray-50 transition">
                      <td className="py-3 px-3 text-gray-500">{idx + 1}</td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-gray-800 flex items-center gap-2">
                          <FaUserTie className="text-indigo-400 shrink-0" />
                          <span>{t.name}</span>
                        </div>
                        <div className="text-xs text-gray-500">
                          {t.teacherId} {t.designation ? `• ${t.designation}` : ""}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700 whitespace-nowrap">
                          {t.campus?.name || "-"}
                        </span>
                      </td>

                      {/* Combined "মূল্যায়নের বিষয়" cell containing the active category buttons */}
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          {activeCategories.length === 0 ? (
                            <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1">
                              কোনো মূল্যায়ন বিভাগ চালু নেই
                            </span>
                          ) : (
                            activeCategories.map((cat, cIdx) => {
                            const catStat = getTeacherCategoryStats(
                              ev,
                              cat,
                              maxScaleVal
                            );
                            const btnLabel = getCategoryButtonLabel(cat, cIdx);
                            const hasDynamic =
                              hasCategorySubSections(cat) ||
                              (cat.criteria || []).some(
                                (cr) => cr.dynamicDutyFilter && cr.dynamicDutyFilter !== "none"
                              );
                            const applicableCriteria = getApplicableCriteriaForTeacher(cat, t);
                            const isPartialCat =
                              Boolean(catStat) &&
                              applicableCriteria.length > 0 &&
                              (catStat.answeredCount || 0) < applicableCriteria.length;
                            const isNoDutyNA =
                              hasDynamic && applicableCriteria.length === 0 && !catStat;
                            const qCount = t.examDutySummary?.questionDuties?.length || 0;
                            const eCount = t.examDutySummary?.examinerDuties?.length || 0;

                            return (
                              <button
                                key={cat.key}
                                type="button"
                                onClick={() =>
                                  openCategoryEvaluationModal(t, cat.key)
                                }
                                title={
                                  isPartialCat
                                    ? `${cat.titleBn} — আংশিক সম্পন্ন (${catStat.answeredCount || 0}/${applicableCriteria.length})`
                                    : catStat
                                    ? `${cat.titleBn} — মূল্যায়ন সম্পন্ন (${
                                        catStat.maxScore > 0
                                          ? `${catStat.totalScore}/${catStat.maxScore}`
                                          : "মন্তব্য"
                                      })`
                                    : isNoDutyNA
                                    ? `${cat.titleBn} — এই টার্মে কোনো পরীক্ষার দায়িত্ব নেই`
                                    : `${cat.titleBn} মূল্যায়ন করুন`
                                }
                                style={
                                  isPartialCat
                                    ? {
                                        backgroundColor: "#fef3c7",
                                        borderColor: "#d97706",
                                        color: "#92400e",
                                      }
                                    : catStat
                                    ? {
                                        backgroundColor: "#dcfce7",
                                        borderColor: "#16a34a",
                                        color: "#14532d",
                                      }
                                    : isNoDutyNA
                                    ? {
                                        backgroundColor: "#f8fafc",
                                        borderColor: "#e2e8f0",
                                        color: "#94a3b8",
                                      }
                                    : undefined
                                }
                                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] font-semibold transition whitespace-nowrap ${
                                  catStat
                                    ? "shadow-xs hover:opacity-90"
                                    : isNoDutyNA
                                    ? "hover:bg-slate-100"
                                    : cat.optional
                                    ? "bg-gray-50 border-gray-200 text-gray-600 hover:bg-indigo-50 hover:text-indigo-700"
                                    : "bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700"
                                }`}
                              >
                                {isPartialCat ? (
                                  <>
                                    <span
                                      className="inline-grid h-4 w-4 place-items-center rounded-full text-white shrink-0"
                                      style={{ backgroundColor: "#d97706" }}
                                    >
                                      <FaClock size={9} />
                                    </span>
                                    <span>{btnLabel}</span>
                                    <span
                                      className="px-1.5 py-0.5 rounded text-[10px] font-bold"
                                      style={{
                                        backgroundColor: "#ffffff",
                                        color: "#b45309",
                                        border: "1px solid #fcd34d",
                                      }}
                                    >
                                      আংশিক ({catStat.answeredCount || 0}/
                                      {applicableCriteria.length})
                                    </span>
                                  </>
                                ) : catStat ? (
                                  <>
                                    <span
                                      className="inline-grid h-4 w-4 place-items-center rounded-full text-white shrink-0"
                                      style={{ backgroundColor: "#16a34a" }}
                                    >
                                      <FaCheck size={9} />
                                    </span>
                                    <span>{btnLabel}</span>
                                    <span
                                      className="px-1.5 py-0.5 rounded text-[10px] font-bold"
                                      style={{
                                        backgroundColor: "#ffffff",
                                        color: "#15803d",
                                        border: "1px solid #86efac",
                                      }}
                                    >
                                      {catStat.maxScore > 0
                                        ? `${catStat.totalScore}/${catStat.maxScore}`
                                        : "মন্তব্য"}
                                    </span>
                                  </>
                                ) : isNoDutyNA ? (
                                  <>
                                    <span>{btnLabel}</span>
                                    <span className="px-1 py-0.5 rounded text-[9px] font-medium bg-slate-100 text-slate-500">
                                      দায়িত্ব নেই
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <FaEdit size={11} />
                                    <span>{btnLabel}</span>
                                    {hasDynamic && (qCount > 0 || eCount > 0) && (
                                      <span className="px-1.5 py-0.5 rounded text-[9.5px] font-bold bg-white/20 text-white">
                                        {qCount > 0 && `Q:${qCount}`}
                                        {qCount > 0 && eCount > 0 && " • "}
                                        {eCount > 0 && `E:${eCount}`}
                                      </span>
                                    )}
                                  </>
                                )}
                              </button>
                            );
                          })
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-center whitespace-nowrap">
                        {ev && (ev.ratings || []).length > 0 ? (
                          ev.maxScore > 0 ? (
                            <div>
                              <div className="font-bold text-indigo-700">
                                {ev.totalScore} / {ev.maxScore}
                              </div>
                              <div className="text-xs text-gray-500">
                                ({ev.percentage}%)
                              </div>
                            </div>
                          ) : (
                            <span className="font-semibold text-emerald-700 text-xs">
                              মন্তব্য সম্পন্ন
                            </span>
                          )
                        ) : (
                          <span className="text-gray-400 text-xs">বাকি</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Single-Category Separate Evaluation Modal */}
      {selectedTeacher && selectedCategory && (
        <div className="print:hidden fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-4xl max-h-[94dvh] sm:max-h-[92vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-gray-200 flex items-center justify-between gap-3 bg-indigo-50">
              <div className="min-w-0">
                <div className="inline-block px-2.5 py-0.5 rounded-md bg-indigo-600 text-white text-xs font-semibold mb-1">
                  {selectedCategory.titleBn}
                </div>
                <h2 className="text-base sm:text-lg font-bold text-gray-800 truncate">
                  {selectedTeacher.name} ({selectedTeacher.teacherId})
                </h2>
                <p className="text-xs text-gray-600">
                  শিফট: {selectedTeacher.campus?.name} | বছর: {year} (
                  {getTermMeta(term).shortBn})
                </p>
              </div>
              <button
                onClick={closeModal}
                className="shrink-0 grid h-10 w-10 place-items-center text-gray-500 hover:text-gray-700 rounded-lg hover:bg-white/60 transition"
                aria-label="Close modal"
              >
                <FaTimes size={18} />
              </button>
            </div>

            {/* Modal Body — Renders ONLY the Selected Category */}
            <div className="p-3 sm:p-4 md:p-6 overflow-y-auto overscroll-contain space-y-4 sm:space-y-5 flex-1">
              {/* Interactive Dynamic Exam Duty Banner */}
              {(selectedCategory.criteria || []).some(
                (cr) => cr.dynamicDutyFilter && cr.dynamicDutyFilter !== "none"
              ) && (
                <div
                  style={{
                    backgroundColor: "#f8fafc",
                    border: "1px solid #cbd5e1",
                  }}
                  className="rounded-xl p-3.5 sm:p-4 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                    <div className="text-xs sm:text-sm font-bold text-slate-800 flex items-center gap-2">
                      <FaClipboardCheck className="text-indigo-600 shrink-0" />
                      <span>
                        নির্ধারিত পরীক্ষার দায়িত্ব ({year} —{" "}
                        {getTermMeta(term).dutyContextLabel})
                      </span>
                    </div>
                    <span
                      style={{
                        backgroundColor:
                          activeModalCriteria.length > 0 ? "#dcfce7" : "#f1f5f9",
                        color:
                          activeModalCriteria.length > 0 ? "#15803d" : "#64748b",
                        border:
                          activeModalCriteria.length > 0
                            ? "1px solid #86efac"
                            : "1px solid #cbd5e1",
                      }}
                      className="self-start sm:self-auto px-2.5 py-0.5 rounded-full text-[11px] font-bold whitespace-nowrap"
                    >
                      {hasCategorySubSections(selectedCategory)
                        ? `মোট মূল্যায়ন ফর্ম: ${activeModalSubInstances.length} টি (${activeModalCriteria.length} টি মানদণ্ড)`
                        : `প্রযোজ্য মূল্যায়ন বিষয়: ${activeModalCriteria.length} / ${selectedCategory.criteria.length} টি`}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {/* Question Setting Duty Card */}
                    <div
                      style={{
                        backgroundColor: selectedTeacher.examDutySummary
                          ?.hasQuestionDuty
                          ? "#eff6ff"
                          : "#ffffff",
                        border: selectedTeacher.examDutySummary?.hasQuestionDuty
                          ? "1px solid #93c5fd"
                          : "1px dashed #cbd5e1",
                      }}
                      className="rounded-lg p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span
                          style={{
                            color: selectedTeacher.examDutySummary
                              ?.hasQuestionDuty
                              ? "#1e40af"
                              : "#64748b",
                          }}
                        >
                          প্রশ্নপত্র প্রণয়ন দায়িত্ব ({getTermMeta(term).qCodes})
                        </span>
                        <span
                          style={{
                            backgroundColor: selectedTeacher.examDutySummary
                              ?.hasQuestionDuty
                              ? "#2563eb"
                              : "#e2e8f0",
                            color: selectedTeacher.examDutySummary
                              ?.hasQuestionDuty
                              ? "#ffffff"
                              : "#64748b",
                          }}
                          className="px-2.5 py-0.5 rounded-full text-[10px] whitespace-nowrap shrink-0"
                        >
                          {selectedTeacher.examDutySummary?.hasQuestionDuty
                            ? `${selectedTeacher.examDutySummary.questionDuties.length} টি সক্রিয়`
                            : "নেই"}
                        </span>
                      </div>
                      {selectedTeacher.examDutySummary?.hasQuestionDuty ? (
                        <div className="flex flex-wrap gap-1">
                          {selectedTeacher.examDutySummary.questionDuties.map(
                            (d, idx) => (
                              <span
                                key={idx}
                                style={{
                                  backgroundColor: "#ffffff",
                                  color: "#1d4ed8",
                                  border: "1px solid #bfdbfe",
                                }}
                                className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold"
                              >
                                {d.label}
                              </span>
                            )
                          )}
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-400">
                          এই টার্মে প্রশ্নপত্র প্রণয়নের দায়িত্ব না থাকায় &quot;প্রশ্নপত্র প্রণয়ন ও সময়মতো জমাদান&quot; বিষয়টি লুকানো আছে।
                        </div>
                      )}
                    </div>

                    {/* Examiner Duty Card */}
                    <div
                      style={{
                        backgroundColor: selectedTeacher.examDutySummary
                          ?.hasExaminerDuty
                          ? "#faf5ff"
                          : "#ffffff",
                        border: selectedTeacher.examDutySummary?.hasExaminerDuty
                          ? "1px solid #d8b4fe"
                          : "1px dashed #cbd5e1",
                      }}
                      className="rounded-lg p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span
                          style={{
                            color: selectedTeacher.examDutySummary
                              ?.hasExaminerDuty
                              ? "#6b21a8"
                              : "#64748b",
                          }}
                        >
                          পরীক্ষক দায়িত্ব ({getTermMeta(term).eCodes})
                        </span>
                        <span
                          style={{
                            backgroundColor: selectedTeacher.examDutySummary
                              ?.hasExaminerDuty
                              ? "#7e22ce"
                              : "#e2e8f0",
                            color: selectedTeacher.examDutySummary
                              ?.hasExaminerDuty
                              ? "#ffffff"
                              : "#64748b",
                          }}
                          className="px-2.5 py-0.5 rounded-full text-[10px] whitespace-nowrap shrink-0"
                        >
                          {selectedTeacher.examDutySummary?.hasExaminerDuty
                            ? `${selectedTeacher.examDutySummary.examinerDuties.length} টি সক্রিয়`
                            : "নেই"}
                        </span>
                      </div>
                      {selectedTeacher.examDutySummary?.hasExaminerDuty ? (
                        <div className="flex flex-wrap gap-1">
                          {selectedTeacher.examDutySummary.examinerDuties.map(
                            (d, idx) => (
                              <span
                                key={idx}
                                style={{
                                  backgroundColor: "#ffffff",
                                  color: "#7e22ce",
                                  border: "1px solid #e9d5ff",
                                }}
                                className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold"
                              >
                                {d.label}
                              </span>
                            )
                          )}
                        </div>
                      ) : (
                        <div className="text-[11px] text-slate-400">
                          এই টার্মে পরীক্ষক দায়িত্ব না থাকায় &quot;নিরীক্ষণ&quot; ও &quot;পুনঃনিরীক্ষণ&quot; বিষয় দুটি লুকানো আছে।
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {selectedCategory.optional && (
                <div className="bg-amber-50/70 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <span className="text-xs sm:text-sm text-gray-700 font-medium">
                    এই শিক্ষক যদি শ্রেণি শিক্ষক না হন, তবে &quot;প্রযোজ্য নয়&quot; নির্বাচন করে সংরক্ষণ করতে পারেন।
                  </span>
                  <label className="inline-flex items-center gap-2 min-h-[38px] text-xs font-semibold text-rose-700 cursor-pointer bg-white px-3 py-1.5 rounded-lg border border-rose-200 self-start sm:self-auto">
                    <input
                      type="checkbox"
                      checked={notApplicable}
                      onChange={(e) => setNotApplicable(e.target.checked)}
                      className="w-4 h-4 rounded text-rose-600 focus:ring-rose-500"
                    />
                    প্রযোজ্য নয় (মূল্যায়ন মুছুন)
                  </label>
                </div>
              )}

              {!(selectedCategory.optional && notApplicable) &&
                activeModalCriteria.length === 0 && (
                  <div
                    style={{
                      backgroundColor: "#f8fafc",
                      border: "1px dashed #94a3b8",
                    }}
                    className="rounded-xl p-6 text-center space-y-1.5"
                  >
                    <div className="text-sm sm:text-base font-bold text-slate-700">
                      এই টার্মে এই শিক্ষকের জন্য কোনো পরীক্ষা সংক্রান্ত দায়িত্ব বরাদ্দ নেই
                    </div>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      {year} শিক্ষাবর্ষের {getTermMeta(term).label} টার্মে উক্ত শিক্ষকের নামে কোনো প্রশ্নপত্র প্রণয়ন ({getTermMeta(term).qCodes}) বা পরীক্ষক ({getTermMeta(term).eCodes}) দায়িত্ব না থাকায় এই বিভাগে কোনো মূল্যায়ন করার প্রয়োজন নেই।
                    </p>
                  </div>
                )}

              {!(selectedCategory.optional && notApplicable) &&
                activeModalCriteria.length > 0 &&
                hasCategorySubSections(selectedCategory) && (
                  <div className="space-y-5">
                    {activeModalSubInstances.map((inst, instIdx) => {
                      const sub = inst.sub;
                      const subScale = getEffectiveScaleWithSub(
                        meta.ratingScale,
                        selectedCategory,
                        sub,
                        null
                      );
                      const subResp = subResponsesMap[inst.instanceKey] || {
                        scriptCount: "",
                        remarks: "",
                      };
                      const isQuestion = sub.dynamicDutyFilter === "question";
                      return (
                        <div
                          key={inst.instanceKey}
                          style={{
                            border: isQuestion
                              ? "1px solid #bfdbfe"
                              : "1px solid #cbd5e1",
                            backgroundColor: "#ffffff",
                          }}
                          className="rounded-xl p-3.5 sm:p-4 space-y-3 shadow-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                                {sub.titleBn}
                              </h3>
                              {activeModalSubInstances.filter(
                                (x) => x.sub.key === sub.key
                              ).length > 1 && (
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                                  #
                                  {activeModalSubInstances
                                    .slice(0, instIdx + 1)
                                    .filter((x) => x.sub.key === sub.key).length}
                                </span>
                              )}
                            </div>
                            {inst.dutyLabel && (
                              <span
                                style={{
                                  backgroundColor: isQuestion
                                    ? "#eff6ff"
                                    : "#faf5ff",
                                  color: isQuestion ? "#1d4ed8" : "#7e22ce",
                                  border: isQuestion
                                    ? "1px solid #bfdbfe"
                                    : "1px solid #e9d5ff",
                                }}
                                className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold"
                              >
                                {inst.dutyLabel}
                              </span>
                            )}
                          </div>

                          {sub.hasScriptCount && (
                            <div className="flex items-center gap-2.5 pt-0.5">
                              <label className="text-sm font-semibold text-slate-800 whitespace-nowrap">
                                {sub.scriptCountLabelBn || "খাতার সংখ্যাঃ"}
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={subResp.scriptCount ?? ""}
                                onChange={(e) =>
                                  setSubResponsesMap((prev) => ({
                                    ...prev,
                                    [inst.instanceKey]: {
                                      ...(prev[inst.instanceKey] || {
                                        remarks: "",
                                      }),
                                      scriptCount: e.target.value,
                                    },
                                  }))
                                }
                                placeholder="সংখ্যা লিখুন"
                                style={{
                                  border: "1.5px solid #334155",
                                  minHeight: "36px",
                                }}
                                className="w-36 px-3 py-1 text-sm font-semibold text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                          )}

                          <div className="overflow-x-auto">
                            <table
                              className="w-full border-collapse bg-white text-sm"
                              style={{ border: "1.5px solid #334155" }}
                            >
                              <thead>
                                <tr className="bg-slate-50">
                                  <th
                                    style={{ border: "1px solid #334155" }}
                                    className="py-2 px-3 text-left font-bold text-slate-900"
                                  >
                                    মূল্যায়নের মানদণ্ড
                                  </th>
                                  {subScale.map((scale) => (
                                    <th
                                      key={scale.value}
                                      style={{ border: "1px solid #334155" }}
                                      className="py-2 px-3 text-center font-bold text-slate-900 w-20 sm:w-24 whitespace-nowrap"
                                    >
                                      {scale.label}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {(sub.criteria || []).map((crit) => {
                                  const mapKey = getSubCritMapKey(
                                    inst.instanceKey,
                                    crit.key
                                  );
                                  const currentVal = ratingsMap[mapKey];
                                  return (
                                    <tr key={mapKey} className="hover:bg-slate-50/70">
                                      <td
                                        style={{ border: "1px solid #334155" }}
                                        className="py-2.5 px-3 text-slate-800 font-medium"
                                      >
                                        {crit.titleBn}
                                      </td>
                                      {subScale.map((scale) => {
                                        const isChecked =
                                          currentVal !== null &&
                                          currentVal !== undefined &&
                                          Number(currentVal) ===
                                            Number(scale.value);
                                        return (
                                          <td
                                            key={scale.value}
                                            style={{
                                              border: "1px solid #334155",
                                            }}
                                            className="p-0 text-center"
                                          >
                                            <label className="flex items-center justify-center w-full h-full py-2.5 px-2 cursor-pointer">
                                              <input
                                                type="radio"
                                                name={`subcrit_${mapKey}`}
                                                checked={isChecked}
                                                onChange={() =>
                                                  handleRatingChange(
                                                    mapKey,
                                                    scale.value
                                                  )
                                                }
                                                className="w-5 h-5 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                              />
                                            </label>
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          {sub.hasRemarks && (
                            <div className="pt-1.5 space-y-1">
                              <label className="block text-sm font-semibold text-slate-800">
                                {sub.remarksLabelBn ||
                                  "এ ছাড়াও বিশেষ কোনো মন্তব্যঃ"}
                              </label>
                              <textarea
                                rows={2}
                                value={subResp.remarks || ""}
                                onChange={(e) =>
                                  setSubResponsesMap((prev) => ({
                                    ...prev,
                                    [inst.instanceKey]: {
                                      ...(prev[inst.instanceKey] || {
                                        scriptCount: "",
                                      }),
                                      remarks: e.target.value,
                                    },
                                  }))
                                }
                                placeholder="বিশেষ কোনো মন্তব্য থাকলে লিখুন..."
                                style={{ border: "1.5px solid #334155" }}
                                className="w-full px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

              {!(selectedCategory.optional && notApplicable) &&
                activeModalCriteria.length > 0 &&
                !hasCategorySubSections(selectedCategory) && (
                  <div className="border border-gray-200 rounded-xl overflow-hidden">
                    <div className="bg-gray-100 px-4 py-3 border-b border-gray-200 flex items-center justify-between gap-2">
                      <h3 className="font-bold text-gray-800 text-sm md:text-base">
                        {selectedCategory.titleBn}
                      </h3>
                      <span className="text-xs font-medium text-gray-500">
                        মোট বিষয়: {activeModalCriteria.length} টি
                      </span>
                    </div>

                    {/* Mobile & Portrait Tablet Touch Cards (< lg) */}
                    <div className="lg:hidden divide-y divide-gray-100 bg-white">
                      {activeModalCriteria.map((crit, cIdx) => {
                        const currentVal = ratingsMap[crit.key];
                        const effType = getEffectiveInputType(
                          selectedCategory,
                          crit
                        );
                        const effScale = getEffectiveScale(
                          meta.ratingScale,
                          selectedCategory,
                          crit
                        );
                        const matchedDuties = getDutiesForCriterion(
                          crit,
                          selectedTeacher.examDutySummary
                        );
                        return (
                          <div key={crit.key} className="p-3.5 space-y-2.5">
                            <div className="space-y-1">
                              <div className="text-sm font-semibold text-gray-800 leading-snug">
                                <span className="text-gray-400 mr-1.5">{cIdx + 1}.</span>
                                {crit.titleBn}
                              </div>
                              {matchedDuties.length > 0 && (
                                <div className="flex flex-wrap gap-1 pl-4">
                                  {matchedDuties.map((d, dIdx) => (
                                    <span
                                      key={dIdx}
                                      style={{
                                        backgroundColor:
                                          crit.dynamicDutyFilter === "question"
                                            ? "#eff6ff"
                                            : "#faf5ff",
                                        color:
                                          crit.dynamicDutyFilter === "question"
                                            ? "#1d4ed8"
                                            : "#7e22ce",
                                        border:
                                          crit.dynamicDutyFilter === "question"
                                            ? "1px solid #bfdbfe"
                                            : "1px solid #e9d5ff",
                                      }}
                                      className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold"
                                    >
                                      {d.label}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>

                            {effType !== "text" && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {effScale.map((scale) => {
                                  const active = currentVal === scale.value;
                                  return (
                                    <button
                                      key={scale.value}
                                      type="button"
                                      onClick={() =>
                                        handleRatingChange(crit.key, scale.value)
                                      }
                                      className={`min-h-[42px] px-3 py-2 rounded-lg border text-left text-xs font-medium flex items-center justify-between gap-2 transition ${
                                        active
                                          ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                                          : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-indigo-50/40"
                                      }`}
                                    >
                                      <span className="leading-tight">{scale.label}</span>
                                      <span
                                        className={`shrink-0 inline-grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold ${
                                          active
                                            ? "bg-white/20 text-white"
                                            : "bg-white text-gray-600 border border-gray-200"
                                        }`}
                                      >
                                        {scale.value}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            {(effType === "text" || effType === "scale_with_text") && (
                              <div className="space-y-1">
                                {(crit.commentLabelBn || effType === "scale_with_text") && (
                                  <label className="block text-[11px] font-semibold text-indigo-800">
                                    {crit.commentLabelBn || "মন্তব্যের বিষয় / মন্তব্য:"}
                                  </label>
                                )}
                                <textarea
                                  rows={2}
                                  value={textValuesMap[crit.key] || ""}
                                  onChange={(e) =>
                                    setTextValuesMap((prev) => ({
                                      ...prev,
                                      [crit.key]: e.target.value,
                                    }))
                                  }
                                  placeholder={
                                    crit.commentLabelBn
                                      ? `${crit.commentLabelBn} লিখুন...`
                                      : "মূল্যায়ন / মন্তব্য লিখুন..."
                                  }
                                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop & Landscape Tablet Matrix Table or Per-Criterion Custom List (>= lg) */}
                    <div className="hidden lg:block overflow-x-auto">
                      {activeModalCriteria.every(
                        (c) => getEffectiveInputType(selectedCategory, c) === "scale"
                      ) &&
                      areAllCriteriaScalesIdentical(
                        meta.ratingScale,
                        selectedCategory,
                        activeModalCriteria
                      ) ? (
                        (() => {
                          const sharedScale = getEffectiveScale(
                            meta.ratingScale,
                            selectedCategory,
                            activeModalCriteria[0]
                          );
                          return (
                            <table className="w-full text-left border-collapse">
                              <thead>
                                <tr className="bg-gray-50 border-b border-gray-200 text-xs text-gray-600">
                                  <th className="py-2.5 px-4 min-w-[260px]">
                                    মূল্যায়নের বিষয়
                                  </th>
                                  {sharedScale.map((scale) => (
                                    <th
                                      key={scale.value}
                                      className="py-2.5 px-2 text-center min-w-[105px]"
                                    >
                                      <div className="font-semibold text-gray-700">
                                        {scale.label}
                                      </div>
                                      <div className="text-[11px] text-gray-400">
                                        ({scale.value})
                                      </div>
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100 text-sm">
                                {activeModalCriteria.map((crit) => {
                                  const currentVal = ratingsMap[crit.key];
                                  const matchedDuties = getDutiesForCriterion(
                                    crit,
                                    selectedTeacher.examDutySummary
                                  );
                                  return (
                                    <tr key={crit.key} className="hover:bg-indigo-50/30">
                                      <td className="py-3 px-4 text-gray-800 font-medium">
                                        <div>{crit.titleBn}</div>
                                        {matchedDuties.length > 0 && (
                                          <div className="flex flex-wrap gap-1 mt-1">
                                            {matchedDuties.map((d, dIdx) => (
                                              <span
                                                key={dIdx}
                                                style={{
                                                  backgroundColor:
                                                    crit.dynamicDutyFilter === "question"
                                                      ? "#eff6ff"
                                                      : "#faf5ff",
                                                  color:
                                                    crit.dynamicDutyFilter === "question"
                                                      ? "#1d4ed8"
                                                      : "#7e22ce",
                                                  border:
                                                    crit.dynamicDutyFilter === "question"
                                                      ? "1px solid #bfdbfe"
                                                      : "1px solid #e9d5ff",
                                                }}
                                                className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold"
                                              >
                                                {d.label}
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                      </td>
                                      {sharedScale.map((scale) => (
                                        <td key={scale.value} className="p-0 text-center">
                                          <label className="flex items-center justify-center w-full h-full py-3.5 px-2 cursor-pointer">
                                            <input
                                              type="radio"
                                              name={`crit_${crit.key}`}
                                              checked={currentVal === scale.value}
                                              onChange={() =>
                                                handleRatingChange(crit.key, scale.value)
                                              }
                                              className="w-5 h-5 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                            />
                                          </label>
                                        </td>
                                      ))}
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          );
                        })()
                      ) : (
                        <div className="divide-y divide-gray-100 bg-white">
                          {activeModalCriteria.map((crit, cIdx) => {
                            const currentVal = ratingsMap[crit.key];
                            const effType = getEffectiveInputType(
                              selectedCategory,
                              crit
                            );
                            const effScale = getEffectiveScale(
                              meta.ratingScale,
                              selectedCategory,
                              crit
                            );
                            const matchedDuties = getDutiesForCriterion(
                              crit,
                              selectedTeacher.examDutySummary
                            );
                            return (
                              <div key={crit.key} className="p-4 space-y-2.5">
                                <div className="space-y-1">
                                  <div className="text-sm font-semibold text-gray-800">
                                    <span className="text-gray-400 mr-1.5">
                                      {cIdx + 1}.
                                    </span>
                                    {crit.titleBn}
                                  </div>
                                  {matchedDuties.length > 0 && (
                                    <div className="flex flex-wrap gap-1 pl-4">
                                      {matchedDuties.map((d, dIdx) => (
                                        <span
                                          key={dIdx}
                                          style={{
                                            backgroundColor:
                                              crit.dynamicDutyFilter === "question"
                                                ? "#eff6ff"
                                                : "#faf5ff",
                                            color:
                                              crit.dynamicDutyFilter === "question"
                                                ? "#1d4ed8"
                                                : "#7e22ce",
                                            border:
                                              crit.dynamicDutyFilter === "question"
                                                ? "1px solid #bfdbfe"
                                                : "1px solid #e9d5ff",
                                          }}
                                          className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold"
                                        >
                                          {d.label}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                {effType !== "text" && (
                                  <div className="flex flex-wrap gap-2">
                                    {effScale.map((scale) => {
                                      const active = currentVal === scale.value;
                                      return (
                                        <button
                                          key={scale.value}
                                          type="button"
                                          onClick={() =>
                                            handleRatingChange(crit.key, scale.value)
                                          }
                                          className={`px-3 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 transition ${
                                            active
                                              ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                                              : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-indigo-50"
                                          }`}
                                        >
                                          <span>{scale.label}</span>
                                          <span
                                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                                              active
                                                ? "bg-white/20 text-white"
                                                : "bg-white text-gray-600 border border-gray-200"
                                            }`}
                                          >
                                            {scale.value}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}

                                {(effType === "text" || effType === "scale_with_text") && (
                                  <div className="space-y-1">
                                    {(crit.commentLabelBn || effType === "scale_with_text") && (
                                      <label className="block text-xs font-semibold text-indigo-800">
                                        {crit.commentLabelBn || "মন্তব্যের বিষয় / মন্তব্য:"}
                                      </label>
                                    )}
                                    <textarea
                                      rows={2}
                                      value={textValuesMap[crit.key] || ""}
                                      onChange={(e) =>
                                        setTextValuesMap((prev) => ({
                                          ...prev,
                                          [crit.key]: e.target.value,
                                        }))
                                      }
                                      placeholder={
                                        crit.commentLabelBn
                                          ? `${crit.commentLabelBn} লিখুন...`
                                          : "মূল্যায়ন / মন্তব্য লিখুন..."
                                      }
                                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                    />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

              {/* Category-Specific Remarks */}
              {!(selectedCategory.optional && notApplicable) &&
                activeModalCriteria.length > 0 &&
                !hasCategorySubSections(selectedCategory) && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      এই বিভাগের মন্তব্য / পরামর্শ (ঐচ্ছিক)
                    </label>
                    <textarea
                      rows={2}
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder={`${selectedCategory.titleBn} বিষয়ে কোনো মন্তব্য থাকলে লিখুন...`}
                      className="w-full border border-gray-300 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                  </div>
                )}
            </div>

            {/* Modal Footer */}
            <div className="px-4 sm:px-6 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-gray-200 bg-gray-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="text-xs sm:text-sm text-gray-700">
                {selectedCategory.optional && notApplicable ? (
                  <span className="text-rose-600 font-semibold">
                    এই শিক্ষকের জন্য বিভাগটি প্রযোজ্য নয় হিসেবে সংরক্ষিত হবে
                  </span>
                ) : activeModalCriteria.length === 0 ? (
                  <span className="text-slate-500 font-medium">
                    এই টার্মে কোনো প্রযোজ্য পরীক্ষার দায়িত্ব নেই
                  </span>
                ) : (
                  <>
                    সম্পন্ন:{" "}
                    <span className="font-bold">{liveStats.filledCount}</span> /{" "}
                    {liveStats.requiredCount}
                    {liveStats.maxScore > 0 ? (
                      <>
                        {" "}
                        | এই বিভাগের স্কোর:{" "}
                        <span className="font-bold text-indigo-700">
                          {liveStats.totalScore} / {liveStats.maxScore}
                        </span>{" "}
                        ({liveStats.percentage}%)
                      </>
                    ) : (
                      <span className="text-indigo-700 font-semibold">
                        {" "}
                        | মন্তব্য ভিত্তিক মূল্যায়ন
                      </span>
                    )}
                  </>
                )}
              </div>
              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <button
                  onClick={closeModal}
                  className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 transition"
                >
                  {activeModalCriteria.length === 0 &&
                  !(selectedCategory.optional && notApplicable)
                    ? "বন্ধ করুন"
                    : "বাতিল"}
                </button>
                {(activeModalCriteria.length > 0 ||
                  (selectedCategory.optional && notApplicable)) && (
                  <button
                    onClick={handleSaveCategory}
                    disabled={saving}
                    className="flex-1 sm:flex-initial min-h-[44px] px-5 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition disabled:opacity-50"
                  >
                    {saving
                      ? "সংরক্ষণ হচ্ছে..."
                      : !(selectedCategory.optional && notApplicable) &&
                        liveStats.filledCount > 0 &&
                        liveStats.filledCount < liveStats.requiredCount
                      ? `আংশিক সংরক্ষণ করুন (${liveStats.filledCount}/${liveStats.requiredCount})`
                      : "এই বিভাগ সংরক্ষণ করুন"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Printable Shift-wise Report */}
      <div className="hidden print:block bg-white text-slate-900 p-2 font-sans">
        {/* Official Header */}
        <div className="flex items-center justify-between border-b-2 border-slate-800 pb-3 mb-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              ফয়েজুর রহমান আইডিয়াল ইনস্টিটিউট (FRII)
            </h2>
            <p className="text-sm font-semibold text-indigo-800 mt-0.5">
              শিফট ভিত্তিক শিক্ষক মূল্যায়ন প্রতিবেদন — {selectedBranchName}
              {activeTabCategoryObj ? ` (${activeTabCategoryObj.titleBn})` : ""}
            </p>
          </div>
          <div className="text-right text-xs text-slate-600 space-y-0.5">
            <div>
              <span className="font-semibold">শিক্ষাবর্ষ:</span> {year} |{" "}
              <span className="font-semibold">টার্ম:</span>{" "}
              {getTermMeta(term).label}
            </div>
            <div>
              <span className="font-semibold">প্রিন্টের তারিখ:</span>{" "}
              {new Date().toLocaleDateString("bn-BD", {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}
            </div>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-4 gap-3 mb-4 text-center">
          <div
            style={{ border: "1px solid #94a3b8" }}
            className="rounded-md py-2 px-3 bg-slate-50"
          >
            <div className="text-[11px] text-slate-500 font-medium">মোট শিক্ষক</div>
            <div className="text-base font-bold text-slate-900">
              {summary.total} জন
            </div>
          </div>
          <div
            style={{ border: "1px solid #94a3b8" }}
            className="rounded-md py-2 px-3 bg-slate-50"
          >
            <div className="text-[11px] text-slate-500 font-medium">
              মূল্যায়ন সম্পন্ন
            </div>
            <div className="text-base font-bold text-emerald-700">
              {summary.evaluated} জন
            </div>
          </div>
          <div
            style={{ border: "1px solid #94a3b8" }}
            className="rounded-md py-2 px-3 bg-slate-50"
          >
            <div className="text-[11px] text-slate-500 font-medium">
              মূল্যায়ন বাকি
            </div>
            <div className="text-base font-bold text-amber-700">
              {summary.pending} জন
            </div>
          </div>
          <div
            style={{ border: "1px solid #94a3b8" }}
            className="rounded-md py-2 px-3 bg-slate-50"
          >
            <div className="text-[11px] text-slate-500 font-medium">গড় স্কোর</div>
            <div className="text-base font-bold text-indigo-700">
              {summary.avgPct}%
            </div>
          </div>
        </div>

        {/* Polished Report Table */}
        <table
          className="w-full border-collapse text-[10.5px]"
          style={{ border: "1px solid #334155", borderCollapse: "collapse" }}
        >
          <thead>
            <tr className="bg-slate-100 text-slate-800">
              <th
                style={{ border: "1px solid #475569" }}
                className="py-2 px-1.5 text-center w-9"
              >
                ক্র.নং
              </th>
              <th
                style={{ border: "1px solid #475569" }}
                className="py-2 px-2 text-left"
              >
                শিক্ষকের নাম ও আইডি
              </th>
              <th
                style={{ border: "1px solid #475569" }}
                className="py-2 px-1.5 text-center whitespace-nowrap"
              >
                শিফট
              </th>
              {activeTabCategoryObj ? (
                <>
                  <th
                    style={{ border: "1px solid #475569" }}
                    className="py-2 px-2 text-center whitespace-nowrap"
                  >
                    প্রাপ্ত স্কোর
                  </th>
                  <th
                    style={{ border: "1px solid #475569" }}
                    className="py-2 px-2 text-center whitespace-nowrap"
                  >
                    শতকরা (%)
                  </th>
                  <th
                    style={{ border: "1px solid #475569" }}
                    className="py-2 px-2 text-left"
                  >
                    মন্তব্য
                  </th>
                </>
              ) : (
                <>
                  {activeCategories.map((cat, idx) => (
                    <th
                      key={cat.key}
                      style={{ border: "1px solid #475569" }}
                      className="py-2 px-1.5 text-center whitespace-nowrap"
                    >
                      {getShortCategoryTitle(cat, idx)}
                    </th>
                  ))}
                  <th
                    style={{ border: "1px solid #475569" }}
                    className="py-2 px-1.5 text-center whitespace-nowrap"
                  >
                    মোট স্কোর
                  </th>
                  <th
                    style={{ border: "1px solid #475569" }}
                    className="py-2 px-1.5 text-center whitespace-nowrap"
                  >
                    শতকরা (%)
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {filteredTeachers.map((t, idx) => {
              const ev = t.evaluation;
              if (activeTabCategoryObj) {
                const catStat = getTeacherCategoryStats(
                  ev,
                  activeTabCategoryObj,
                  maxScaleVal
                );
                return (
                  <tr
                    key={t._id}
                    className="even:bg-slate-50/70 break-inside-avoid"
                  >
                    <td
                      style={{ border: "1px solid #64748b" }}
                      className="py-1.5 px-1.5 text-center text-slate-600"
                    >
                      {idx + 1}
                    </td>
                    <td
                      style={{ border: "1px solid #64748b" }}
                      className="py-1.5 px-2"
                    >
                      <div className="font-semibold text-slate-900">{t.name}</div>
                      <div className="text-[10px] text-slate-500">
                        {t.teacherId}
                      </div>
                    </td>
                    <td
                      style={{ border: "1px solid #64748b" }}
                      className="py-1.5 px-1.5 text-center whitespace-nowrap font-medium"
                    >
                      {t.campus?.name || "-"}
                    </td>
                    <td
                      style={{ border: "1px solid #64748b" }}
                      className="py-1.5 px-2 text-center whitespace-nowrap font-semibold"
                    >
                      {catStat
                        ? catStat.maxScore > 0
                          ? `${catStat.totalScore} / ${catStat.maxScore}`
                          : "মন্তব্য সম্পন্ন"
                        : activeTabCategoryObj.optional ||
                          getApplicableCriteriaForTeacher(activeTabCategoryObj, t)
                            .length === 0
                        ? "প্রযোজ্য নয়"
                        : "বাকি"}
                    </td>
                    <td
                      style={{ border: "1px solid #64748b" }}
                      className="py-1.5 px-2 text-center whitespace-nowrap font-semibold"
                    >
                      {catStat
                        ? catStat.maxScore > 0
                          ? `${catStat.percentage}%`
                          : "-"
                        : "-"}
                    </td>
                    <td
                      style={{ border: "1px solid #64748b" }}
                      className="py-1.5 px-2 text-slate-700"
                    >
                      {(() => {
                        const critMap = new Map(
                          (activeTabCategoryObj.criteria || []).map((cr) => [
                            cr.key,
                            cr,
                          ])
                        );
                        const itemNotes = (ev?.ratings || [])
                          .filter(
                            (r) =>
                              r.categoryKey === activeTabCategoryObj.key &&
                              r.textValue
                          )
                          .map((r) => {
                            const cr = critMap.get(r.criterionKey);
                            const label =
                              cr?.commentLabelBn || cr?.titleBn || "";
                            return label ? `${label}: ${r.textValue}` : r.textValue;
                          });
                        const allNotes = [
                          ...itemNotes,
                          catStat?.remarks || "",
                        ].filter(Boolean);
                        return allNotes.length > 0 ? allNotes.join(" | ") : "-";
                      })()}
                    </td>
                  </tr>
                );
              }

              return (
                <tr
                  key={t._id}
                  className="even:bg-slate-50/70 break-inside-avoid"
                >
                  <td
                    style={{ border: "1px solid #64748b" }}
                    className="py-1.5 px-1.5 text-center text-slate-600"
                  >
                    {idx + 1}
                  </td>
                  <td
                    style={{ border: "1px solid #64748b" }}
                    className="py-1.5 px-2"
                  >
                    <div className="font-semibold text-slate-900">{t.name}</div>
                    <div className="text-[10px] text-slate-500">
                      {t.teacherId}
                    </div>
                  </td>
                  <td
                    style={{ border: "1px solid #64748b" }}
                    className="py-1.5 px-1.5 text-center whitespace-nowrap font-medium"
                  >
                    {t.campus?.name || "-"}
                  </td>
                  {activeCategories.map((cat) => {
                    const catStat = getTeacherCategoryStats(ev, cat, maxScaleVal);
                    const isCatNA =
                      cat.optional ||
                      getApplicableCriteriaForTeacher(cat, t).length === 0;
                    return (
                      <td
                        key={cat.key}
                        style={{ border: "1px solid #64748b" }}
                        className="py-1.5 px-1.5 text-center whitespace-nowrap"
                      >
                        {catStat ? (
                          <span className="font-semibold">
                            {catStat.maxScore > 0
                              ? `${catStat.totalScore}/${catStat.maxScore}`
                              : "মন্তব্য"}
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            {isCatNA ? "N/A" : "বাকি"}
                          </span>
                        )}
                      </td>
                    );
                  })}
                  <td
                    style={{ border: "1px solid #64748b" }}
                    className="py-1.5 px-1.5 text-center whitespace-nowrap font-semibold"
                  >
                    {ev && ev.maxScore > 0
                      ? `${ev.totalScore}/${ev.maxScore}`
                      : "বাকি"}
                  </td>
                  <td
                    style={{ border: "1px solid #64748b" }}
                    className="py-1.5 px-1.5 text-center whitespace-nowrap font-semibold"
                  >
                    {ev && ev.maxScore > 0 ? `${ev.percentage}%` : "-"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Signature Footer */}
        <div className="mt-12 pt-4 grid grid-cols-3 gap-8 text-center text-xs text-slate-700 break-inside-avoid">
          <div>
            <div className="border-t border-slate-400 pt-1.5 font-semibold">
              শিফট ইনচার্জের স্বাক্ষর
            </div>
          </div>
          <div>
            <div className="border-t border-slate-400 pt-1.5 font-semibold">
              কো-অর্ডিনেটরের স্বাক্ষর
            </div>
          </div>
          <div>
            <div className="border-t border-slate-400 pt-1.5 font-semibold">
              প্রধান শিক্ষকের স্বাক্ষর
            </div>
          </div>
        </div>
      </div>

      {/* Super Admin Settings Modal */}
      {showSettingsModal && (
        <div className="print:hidden fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-xl w-full max-w-4xl max-h-[94dvh] sm:max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-gray-200 flex items-center justify-between gap-3 bg-amber-50">
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold text-gray-800 flex items-center gap-2">
                  <FaCog className="text-amber-600 shrink-0" />
                  <span className="truncate">
                    মূল্যায়ন বিষয় ও মানদণ্ড সেটিংস (সুপার এডমিন)
                  </span>
                </h2>
                <p className="text-xs text-gray-600">
                  এখান থেকে মূল্যায়নের মানদণ্ড (Rating Scale) এবং বিভাগ ও বিষয়সমূহ পরিবর্তন করতে পারবেন।
                </p>
              </div>
              <button
                onClick={() => setShowSettingsModal(false)}
                className="shrink-0 grid h-10 w-10 place-items-center text-gray-500 hover:text-gray-700 rounded-lg hover:bg-white/60 transition"
                aria-label="Close settings"
              >
                <FaTimes size={18} />
              </button>
            </div>

            <div className="p-4 md:p-6 overflow-y-auto space-y-6 flex-1">
              {/* Active Year & Term Control (Admin Only) */}
              <div
                style={{
                  backgroundColor: "#eff6ff",
                  border: "1px solid #bfdbfe",
                }}
                className="rounded-xl p-4 space-y-3"
              >
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">
                    সক্রিয় মূল্যায়ন বছর ও টার্ম নির্ধারণ (সকল ইউজারের জন্য)
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    ইনচার্জ, প্রধান শিক্ষক ও কো-অর্ডিনেটর শুধুমাত্র এখানে নির্ধারিত বছর ও টার্মেই মূল্যায়ন দেখতে ও সংরক্ষণ করতে পারবেন।
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      সক্রিয় বছর (Active Year)
                    </label>
                    <input
                      type="number"
                      min={2020}
                      max={2100}
                      value={editActiveYear}
                      onChange={(e) => setEditActiveYear(Number(e.target.value))}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      সক্রিয় টার্ম (Active Term)
                    </label>
                    <select
                      value={editActiveTerm}
                      onChange={(e) => setEditActiveTerm(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white font-semibold"
                    >
                      {TERM_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Rating Scale Editor */}
              <div className="border border-gray-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-gray-800 text-sm">
                    মূল্যায়নের মানদণ্ড (Rating Scale)
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setEditScale((prev) => [
                        ...prev,
                        { value: prev.length + 1, label: "New Scale" },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs px-2.5 py-1 bg-indigo-50 text-indigo-700 rounded-lg hover:bg-indigo-100"
                  >
                    <FaPlus /> মানদণ্ড যোগ করুন
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {editScale.map((scale, sIdx) => (
                    <div
                      key={sIdx}
                      className="flex items-center gap-2 bg-gray-50 p-2 rounded-lg border border-gray-200"
                    >
                      <input
                        type="number"
                        min={1}
                        value={scale.value}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setEditScale((prev) =>
                            prev.map((item, i) =>
                              i === sIdx ? { ...item, value: val } : item
                            )
                          );
                        }}
                        className="w-16 border border-gray-300 rounded px-2 py-1 text-xs"
                      />
                      <input
                        type="text"
                        value={scale.label}
                        onChange={(e) => {
                          const lbl = e.target.value;
                          setEditScale((prev) =>
                            prev.map((item, i) =>
                              i === sIdx ? { ...item, label: lbl } : item
                            )
                          );
                        }}
                        className="flex-1 border border-gray-300 rounded px-2 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditScale((prev) => prev.filter((_, i) => i !== sIdx))
                        }
                        className="text-red-500 hover:text-red-700 p-1"
                      >
                        <FaTrash size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Categories & Criteria Editor */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-gray-800 text-sm">
                    মূল্যায়নের বিভাগ ও বিষয়সমূহ
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setEditCategories((prev) => [
                        ...prev,
                        {
                          key: `cat_${Date.now()}`,
                          titleBn: "নতুন বিভাগ",
                          isEnabled: true,
                          optional: false,
                          evaluationMode: "mixed",
                          criteria: [
                            {
                              key: `crit_${Date.now()}`,
                              titleBn: "নতুন বিষয়",
                              inputType: "scale",
                              commentLabelBn: "",
                            },
                          ],
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs px-3 py-1.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
                  >
                    <FaPlus /> নতুন বিভাগ
                  </button>
                </div>

                {editCategories.map((cat, cIdx) => {
                  const catEnabled = cat.isEnabled !== false;
                  return (
                  <div
                    key={cat.key || cIdx}
                    style={{
                      backgroundColor: catEnabled ? "#ffffff" : "#f8fafc",
                      borderColor: catEnabled ? "#cbd5e1" : "#e2e8f0",
                    }}
                    className={`border rounded-xl p-4 space-y-3 transition ${
                      catEnabled ? "" : "opacity-80"
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setEditCategories((prev) =>
                            prev.map((c, i) =>
                              i === cIdx
                                ? { ...c, isEnabled: c.isEnabled === false }
                                : c
                            )
                          )
                        }
                        style={
                          catEnabled
                            ? {
                                backgroundColor: "#dcfce7",
                                borderColor: "#16a34a",
                                color: "#14532d",
                              }
                            : {
                                backgroundColor: "#f1f5f9",
                                borderColor: "#94a3b8",
                                color: "#475569",
                              }
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold whitespace-nowrap transition hover:opacity-90"
                        title="এই বিভাগের মূল্যায়ন চালু বা বন্ধ করুন"
                      >
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full"
                          style={{
                            backgroundColor: catEnabled ? "#16a34a" : "#94a3b8",
                          }}
                        />
                        {catEnabled ? "চালু (UI-এ দেখাবে)" : "বন্ধ (UI-এ লুকানো)"}
                      </button>
                      <input
                        type="text"
                        value={cat.titleBn}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditCategories((prev) =>
                            prev.map((c, i) =>
                              i === cIdx ? { ...c, titleBn: val } : c
                            )
                          );
                        }}
                        className="flex-1 min-w-[200px] border border-gray-300 rounded-lg px-3 py-1.5 text-sm font-semibold"
                        placeholder="বিভাগের নাম"
                      />
                      <select
                        value={cat.evaluationMode || "mixed"}
                        onChange={(e) => {
                          const nextMode = e.target.value;
                          setEditCategories((prev) =>
                            prev.map((c, i) => {
                              if (i !== cIdx) return c;
                              const nextCriteria = (c.criteria || []).map((cr) => {
                                if (nextMode === "scale") {
                                  return { ...cr, inputType: "scale" };
                                }
                                if (nextMode === "text") {
                                  return { ...cr, inputType: "text" };
                                }
                                return cr;
                              });
                              return {
                                ...c,
                                evaluationMode: nextMode,
                                criteria: nextCriteria,
                              };
                            })
                          );
                        }}
                        className="border border-indigo-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold bg-white text-indigo-800"
                        style={{ minHeight: "34px" }}
                        title="এই বিভাগের মূল্যায়নের পদ্ধতি"
                      >
                        <option value="scale">বিভাগের ধরন: শুধু সিলেকশন</option>
                        <option value="text">বিভাগের ধরন: শুধু মন্তব্য</option>
                        <option value="mixed">
                          বিভাগের ধরন: কিছু সিলেকশন ও কিছু মন্তব্য
                        </option>
                      </select>
                      <label className="inline-flex items-center gap-1.5 text-xs text-gray-700 bg-white px-2.5 py-1.5 rounded-lg border border-gray-200">
                        <input
                          type="checkbox"
                          checked={Boolean(cat.optional)}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setEditCategories((prev) =>
                              prev.map((c, i) =>
                                i === cIdx ? { ...c, optional: checked } : c
                              )
                            );
                          }}
                        />
                        ঐচ্ছিক (প্রযোজ্য ক্ষেত্রে)
                      </label>
                      {cat.evaluationMode !== "text" && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditCategories((prev) =>
                              prev.map((c, i) => {
                                if (i !== cIdx) return c;
                                const hasCustom =
                                  Array.isArray(c.ratingScale) &&
                                  c.ratingScale.length > 0;
                                return {
                                  ...c,
                                  ratingScale: hasCustom
                                    ? undefined
                                    : editScale.map((s) => ({ ...s })),
                                };
                              })
                            );
                          }}
                          className={`text-xs px-2.5 py-1.5 rounded-lg border font-medium transition ${
                            Array.isArray(cat.ratingScale) &&
                            cat.ratingScale.length > 0
                              ? "bg-amber-50 text-amber-800 border-amber-300"
                              : "bg-white text-gray-600 border-gray-200 hover:bg-indigo-50"
                          }`}
                        >
                          {Array.isArray(cat.ratingScale) &&
                          cat.ratingScale.length > 0
                            ? "ডিফল্ট মানদণ্ড ব্যবহার করুন"
                            : "বিভাগের নিজস্ব মানদণ্ড"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setEditCategories((prev) =>
                            prev.filter((_, i) => i !== cIdx)
                          )
                        }
                        className="text-red-500 hover:text-red-700 p-1.5 text-xs inline-flex items-center gap-1"
                      >
                        <FaTrash /> মুছুন
                      </button>
                    </div>

                    {Array.isArray(cat.ratingScale) &&
                      cat.ratingScale.length > 0 && (
                        <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-amber-900">
                              এই বিভাগের নিজস্ব মানদণ্ড:
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditCategories((prev) =>
                                  prev.map((c, i) =>
                                    i === cIdx
                                      ? {
                                          ...c,
                                          ratingScale: [
                                            ...(c.ratingScale || []),
                                            {
                                              value: (c.ratingScale?.length || 0) + 1,
                                              label: "New",
                                            },
                                          ],
                                        }
                                      : c
                                  )
                                );
                              }}
                              className="inline-flex items-center gap-1 text-[11px] px-2 py-1 bg-white text-indigo-700 border border-indigo-200 rounded hover:bg-indigo-50"
                            >
                              <FaPlus size={9} /> যোগ করুন
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            {cat.ratingScale.map((sc, sIdx) => (
                              <div
                                key={sIdx}
                                className="flex items-center gap-1.5 bg-white p-1.5 rounded border border-amber-200"
                              >
                                <input
                                  type="number"
                                  min={1}
                                  value={sc.value}
                                  onChange={(e) => {
                                    const val = Number(e.target.value);
                                    setEditCategories((prev) =>
                                      prev.map((c, i) =>
                                        i === cIdx
                                          ? {
                                              ...c,
                                              ratingScale: c.ratingScale.map(
                                                (item, idx) =>
                                                  idx === sIdx
                                                    ? { ...item, value: val }
                                                    : item
                                              ),
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                  className="w-14 border border-gray-300 rounded px-1.5 py-1 text-xs"
                                />
                                <input
                                  type="text"
                                  value={sc.label}
                                  onChange={(e) => {
                                    const lbl = e.target.value;
                                    setEditCategories((prev) =>
                                      prev.map((c, i) =>
                                        i === cIdx
                                          ? {
                                              ...c,
                                              ratingScale: c.ratingScale.map(
                                                (item, idx) =>
                                                  idx === sIdx
                                                    ? { ...item, label: lbl }
                                                    : item
                                              ),
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                  className="flex-1 border border-gray-300 rounded px-2 py-1 text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditCategories((prev) =>
                                      prev.map((c, i) =>
                                        i === cIdx
                                          ? {
                                              ...c,
                                              ratingScale: c.ratingScale.filter(
                                                (_, idx) => idx !== sIdx
                                              ),
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                  className="text-red-500 hover:text-red-700 p-1"
                                >
                                  <FaTrash size={11} />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                    {hasCategorySubSections(cat) && (
                      <div className="space-y-3 pl-2 border-l-2 border-indigo-300">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-indigo-800">
                            উপ-বিভাগসমূহ (Sub-Sections — যেমন: প্রশ্নপত্র প্রণয়ন, পরীক্ষণ-নিরীক্ষণ, পুনঃনিরীক্ষণ)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setEditCategories((prev) =>
                                prev.map((c, i) =>
                                  i === cIdx
                                    ? {
                                        ...c,
                                        subSections: [
                                          ...(c.subSections || []),
                                          {
                                            key: `sub_${Date.now()}`,
                                            titleBn: "নতুন উপ-বিভাগ",
                                            dynamicDutyFilter: "none",
                                            hasScriptCount: false,
                                            scriptCountLabelBn: "খাতার সংখ্যাঃ",
                                            hasRemarks: false,
                                            remarksLabelBn:
                                              "এ ছাড়াও বিশেষ কোনো মন্তব্যঃ",
                                            ratingScale: [
                                              { value: 1, label: "হ্যাঁ" },
                                              { value: 0, label: "না" },
                                            ],
                                            criteria: [
                                              {
                                                key: `scrit_${Date.now()}`,
                                                titleBn: "নতুন মানদণ্ড",
                                                inputType: "scale",
                                              },
                                            ],
                                          },
                                        ],
                                      }
                                    : c
                                )
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 bg-indigo-600 text-white rounded-md hover:bg-indigo-700"
                          >
                            <FaPlus size={9} /> উপ-বিভাগ যোগ করুন
                          </button>
                        </div>

                        {cat.subSections.map((sub, sIdx) => (
                          <div
                            key={sub.key || sIdx}
                            className="bg-white border border-slate-300 rounded-lg p-3 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="text"
                                value={sub.titleBn}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setEditCategories((prev) =>
                                    prev.map((c, i) =>
                                      i === cIdx
                                        ? {
                                            ...c,
                                            subSections: c.subSections.map(
                                              (sb, idx) =>
                                                idx === sIdx
                                                  ? { ...sb, titleBn: val }
                                                  : sb
                                            ),
                                          }
                                        : c
                                    )
                                  );
                                }}
                                className="flex-1 min-w-[180px] border border-gray-300 rounded px-2.5 py-1 text-xs font-bold"
                                style={{ minHeight: "32px" }}
                                placeholder="উপ-বিভাগের নাম"
                              />
                              <select
                                value={sub.dynamicDutyFilter || "none"}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setEditCategories((prev) =>
                                    prev.map((c, i) =>
                                      i === cIdx
                                        ? {
                                            ...c,
                                            subSections: c.subSections.map(
                                              (sb, idx) =>
                                                idx === sIdx
                                                  ? {
                                                      ...sb,
                                                      dynamicDutyFilter: val,
                                                    }
                                                  : sb
                                            ),
                                          }
                                        : c
                                    )
                                  );
                                }}
                                className="border border-gray-300 rounded px-2 py-1 text-[11px] bg-white"
                                style={{ minHeight: "32px" }}
                              >
                                <option value="none">সর্বদা প্রযোজ্য</option>
                                <option value="question">
                                  ডায়নামিক: প্রশ্নপত্র প্রণয়ন (Q-*)
                                </option>
                                <option value="examiner">
                                  ডায়নামিক: পরীক্ষক দায়িত্ব (E-*)
                                </option>
                                <option value="scrutinizer">
                                  ডায়নামিক: স্ক্রুটিনাইজার (S-*)
                                </option>
                              </select>
                              <label className="inline-flex items-center gap-1 text-[11px] text-slate-700 bg-slate-50 px-2 py-1 rounded border border-slate-200 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(sub.hasScriptCount)}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setEditCategories((prev) =>
                                      prev.map((c, i) =>
                                        i === cIdx
                                          ? {
                                              ...c,
                                              subSections: c.subSections.map(
                                                (sb, idx) =>
                                                  idx === sIdx
                                                    ? {
                                                        ...sb,
                                                        hasScriptCount: checked,
                                                      }
                                                    : sb
                                              ),
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                />
                                খাতার সংখ্যা বক্স
                              </label>
                              <label className="inline-flex items-center gap-1 text-[11px] text-slate-700 bg-slate-50 px-2 py-1 rounded border border-slate-200 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(sub.hasRemarks)}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setEditCategories((prev) =>
                                      prev.map((c, i) =>
                                        i === cIdx
                                          ? {
                                              ...c,
                                              subSections: c.subSections.map(
                                                (sb, idx) =>
                                                  idx === sIdx
                                                    ? {
                                                        ...sb,
                                                        hasRemarks: checked,
                                                      }
                                                    : sb
                                              ),
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                />
                                বিশেষ মন্তব্য বক্স
                              </label>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditCategories((prev) =>
                                    prev.map((c, i) =>
                                      i === cIdx
                                        ? {
                                            ...c,
                                            subSections: c.subSections.filter(
                                              (_, idx) => idx !== sIdx
                                            ),
                                          }
                                        : c
                                    )
                                  )
                                }
                                className="text-red-500 hover:text-red-700 p-1"
                              >
                                <FaTrash size={11} />
                              </button>
                            </div>

                            <div className="space-y-1.5 pl-2 border-l border-slate-300">
                              {(sub.criteria || []).map((crit, kIdx) => (
                                <div
                                  key={crit.key || kIdx}
                                  className="flex items-center gap-2"
                                >
                                  <input
                                    type="text"
                                    value={crit.titleBn}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setEditCategories((prev) =>
                                        prev.map((c, i) =>
                                          i === cIdx
                                            ? {
                                                ...c,
                                                subSections: c.subSections.map(
                                                  (sb, idx) =>
                                                    idx === sIdx
                                                      ? {
                                                          ...sb,
                                                          criteria:
                                                            sb.criteria.map(
                                                              (cr, j) =>
                                                                j === kIdx
                                                                  ? {
                                                                      ...cr,
                                                                      titleBn:
                                                                        val,
                                                                    }
                                                                  : cr
                                                            ),
                                                        }
                                                      : sb
                                                ),
                                              }
                                            : c
                                        )
                                      );
                                    }}
                                    className="flex-1 border border-gray-300 rounded px-2.5 py-1 text-xs"
                                    style={{ minHeight: "30px" }}
                                    placeholder="মূল্যায়নের মানদণ্ড লিখুন..."
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditCategories((prev) =>
                                        prev.map((c, i) =>
                                          i === cIdx
                                            ? {
                                                ...c,
                                                subSections: c.subSections.map(
                                                  (sb, idx) =>
                                                    idx === sIdx
                                                      ? {
                                                          ...sb,
                                                          criteria:
                                                            sb.criteria.filter(
                                                              (_, j) =>
                                                                j !== kIdx
                                                            ),
                                                        }
                                                      : sb
                                                ),
                                              }
                                            : c
                                        )
                                      )
                                    }
                                    className="text-red-500 hover:text-red-700 p-1"
                                  >
                                    <FaTrash size={11} />
                                  </button>
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() =>
                                  setEditCategories((prev) =>
                                    prev.map((c, i) =>
                                      i === cIdx
                                        ? {
                                            ...c,
                                            subSections: c.subSections.map(
                                              (sb, idx) =>
                                                idx === sIdx
                                                  ? {
                                                      ...sb,
                                                      criteria: [
                                                        ...(sb.criteria || []),
                                                        {
                                                          key: `scrit_${Date.now()}_${
                                                            (sb.criteria || [])
                                                              .length
                                                          }`,
                                                          titleBn: "",
                                                          inputType: "scale",
                                                        },
                                                      ],
                                                    }
                                                  : sb
                                            ),
                                          }
                                        : c
                                    )
                                  )
                                }
                                className="inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:text-indigo-800 font-semibold pt-0.5"
                              >
                                <FaPlus size={9} /> মানদণ্ড সারি যোগ করুন
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {!hasCategorySubSections(cat) && (
                    <div className="space-y-2.5 pl-2 border-l-2 border-indigo-200">
                      {(cat.criteria || []).map((crit, kIdx) => {
                        const effInputType = getEffectiveInputType(cat, crit);
                        const hasCritScale =
                          effInputType !== "text" &&
                          Array.isArray(crit.ratingScale) &&
                          crit.ratingScale.length > 0;
                        return (
                          <div key={crit.key || kIdx} className="space-y-1.5">
                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                              <input
                                type="text"
                                value={crit.titleBn}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setEditCategories((prev) =>
                                    prev.map((c, i) =>
                                      i === cIdx
                                        ? {
                                            ...c,
                                            criteria: c.criteria.map((cr, j) =>
                                              j === kIdx
                                                ? { ...cr, titleBn: val }
                                                : cr
                                            ),
                                          }
                                        : c
                                    )
                                  );
                                }}
                                className="flex-1 min-w-[180px] border border-gray-300 rounded-lg px-3 py-1.5 text-xs bg-white"
                                placeholder={
                                  effInputType === "text"
                                    ? "মন্তব্যের বিষয় লিখুন..."
                                    : "মূল্যায়নের বিষয়"
                                }
                              />
                              <select
                                value={crit.dynamicDutyFilter || "none"}
                                onChange={(e) => {
                                  const nextFilter = e.target.value;
                                  setEditCategories((prev) =>
                                    prev.map((c, i) =>
                                      i === cIdx
                                        ? {
                                            ...c,
                                            criteria: c.criteria.map((cr, j) =>
                                              j === kIdx
                                                ? {
                                                    ...cr,
                                                    dynamicDutyFilter: nextFilter,
                                                  }
                                                : cr
                                            ),
                                          }
                                        : c
                                    )
                                  );
                                }}
                                className="border border-gray-300 rounded-lg px-2 py-1 text-[11px] bg-white"
                                style={{ minHeight: "32px" }}
                                title="ডায়নামিক দায়িত্ব শর্ত (নির্দিষ্ট টার্মে দায়িত্ব থাকলে দেখাবে)"
                              >
                                <option value="none">সর্বদা প্রযোজ্য</option>
                                <option value="question">ডায়নামিক: প্রশ্নপত্র প্রণয়ন (Q-*)</option>
                                <option value="examiner">ডায়নামিক: পরীক্ষক দায়িত্ব (E-*)</option>
                                <option value="scrutinizer">ডায়নামিক: স্ক্রুটিনাইজার (S-*)</option>
                              </select>
                              {cat.evaluationMode === "scale" ? (
                                <span className="px-2 py-1 rounded border border-gray-200 bg-gray-100 text-[11px] text-gray-600 whitespace-nowrap">
                                  শুধু সিলেকশন
                                </span>
                              ) : cat.evaluationMode === "text" ? (
                                <span className="px-2 py-1 rounded border border-amber-200 bg-amber-50 text-[11px] text-amber-800 whitespace-nowrap">
                                  শুধু মন্তব্য
                                </span>
                              ) : (
                                <select
                                  value={crit.inputType || "scale"}
                                  onChange={(e) => {
                                    const nextType = e.target.value;
                                    setEditCategories((prev) =>
                                      prev.map((c, i) =>
                                        i === cIdx
                                          ? {
                                              ...c,
                                              criteria: c.criteria.map((cr, j) =>
                                                j === kIdx
                                                  ? {
                                                      ...cr,
                                                      inputType: nextType,
                                                    }
                                                  : cr
                                              ),
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                  className="border border-gray-300 rounded-lg px-2 py-1 text-[11px] bg-white font-medium"
                                  style={{ minHeight: "32px" }}
                                  title="মূল্যায়নের ধরন নির্বাচন করুন"
                                >
                                  <option value="scale">শুধু সিলেকশন (মানদণ্ড)</option>
                                  <option value="text">শুধু মন্তব্য</option>
                                  <option value="scale_with_text">
                                    সিলেকশন ও মন্তব্য (উভয়ই)
                                  </option>
                                </select>
                              )}
                              {effInputType !== "text" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const baseScale =
                                      Array.isArray(cat.ratingScale) &&
                                      cat.ratingScale.length > 0
                                        ? cat.ratingScale
                                        : editScale;
                                    setEditCategories((prev) =>
                                      prev.map((c, i) =>
                                        i === cIdx
                                          ? {
                                              ...c,
                                              criteria: c.criteria.map((cr, j) =>
                                                j === kIdx
                                                  ? {
                                                      ...cr,
                                                      ratingScale: hasCritScale
                                                        ? undefined
                                                        : baseScale.map((s) => ({
                                                            ...s,
                                                          })),
                                                    }
                                                  : cr
                                              ),
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                  className={`text-[11px] px-2 py-1 rounded border whitespace-nowrap ${
                                    hasCritScale
                                      ? "bg-indigo-50 text-indigo-700 border-indigo-300 font-semibold"
                                      : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                                  }`}
                                  title="এই বিষয়ের জন্য আলাদা মানদণ্ড সেট করুন"
                                >
                                  {hasCritScale ? "ডিফল্ট মানদণ্ড" : "নিজস্ব মানদণ্ড"}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setEditCategories((prev) =>
                                    prev.map((c, i) =>
                                      i === cIdx
                                        ? {
                                            ...c,
                                            criteria: c.criteria.filter(
                                              (_, j) => j !== kIdx
                                            ),
                                          }
                                        : c
                                    )
                                  )
                                }
                                className="text-red-500 hover:text-red-700 p-1"
                              >
                                <FaTrash size={12} />
                              </button>
                            </div>

                            {(effInputType === "text" ||
                              effInputType === "scale_with_text") && (
                              <div className="ml-3 flex flex-col sm:flex-row sm:items-center gap-1.5">
                                <span className="text-[11px] font-semibold text-indigo-700 whitespace-nowrap">
                                  মন্তব্যের বিষয় / নির্দেশিকা:
                                </span>
                                <input
                                  type="text"
                                  value={crit.commentLabelBn || ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setEditCategories((prev) =>
                                      prev.map((c, i) =>
                                        i === cIdx
                                          ? {
                                              ...c,
                                              criteria: c.criteria.map(
                                                (cr, j) =>
                                                  j === kIdx
                                                    ? {
                                                        ...cr,
                                                        commentLabelBn: val,
                                                      }
                                                    : cr
                                              ),
                                            }
                                          : c
                                      )
                                    );
                                  }}
                                  placeholder="যেমন: বিলম্বের কারণ / বিশেষ পর্যবেক্ষণ / উন্নতির ক্ষেত্র (ঐচ্ছিক)"
                                  className="flex-1 border border-indigo-200 rounded-lg px-2.5 py-1 text-[11px] bg-white"
                                  style={{ minHeight: "30px" }}
                                />
                              </div>
                            )}

                            {hasCritScale && (
                              <div className="ml-3 p-2 rounded-lg bg-indigo-50/50 border border-indigo-200 space-y-1.5">
                                <div className="flex items-center justify-between">
                                  <span className="text-[11px] font-semibold text-indigo-900">
                                    বিষয়ের নিজস্ব মানদণ্ড:
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditCategories((prev) =>
                                        prev.map((c, i) =>
                                          i === cIdx
                                            ? {
                                                ...c,
                                                criteria: c.criteria.map(
                                                  (cr, j) =>
                                                    j === kIdx
                                                      ? {
                                                          ...cr,
                                                          ratingScale: [
                                                            ...(cr.ratingScale ||
                                                              []),
                                                            {
                                                              value:
                                                                (cr.ratingScale
                                                                  ?.length ||
                                                                  0) + 1,
                                                              label: "New",
                                                            },
                                                          ],
                                                        }
                                                      : cr
                                                ),
                                              }
                                            : c
                                        )
                                      );
                                    }}
                                    className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 bg-white text-indigo-700 border border-indigo-200 rounded"
                                  >
                                    <FaPlus size={8} /> যোগ করুন
                                  </button>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  {crit.ratingScale.map((sc, sIdx) => (
                                    <div
                                      key={sIdx}
                                      className="flex items-center gap-1 bg-white p-1 rounded border border-indigo-200"
                                    >
                                      <input
                                        type="number"
                                        min={1}
                                        value={sc.value}
                                        onChange={(e) => {
                                          const val = Number(e.target.value);
                                          setEditCategories((prev) =>
                                            prev.map((c, i) =>
                                              i === cIdx
                                                ? {
                                                    ...c,
                                                    criteria: c.criteria.map(
                                                      (cr, j) =>
                                                        j === kIdx
                                                          ? {
                                                              ...cr,
                                                              ratingScale:
                                                                cr.ratingScale.map(
                                                                  (item, idx) =>
                                                                    idx === sIdx
                                                                      ? {
                                                                          ...item,
                                                                          value:
                                                                            val,
                                                                        }
                                                                      : item
                                                                ),
                                                            }
                                                          : cr
                                                    ),
                                                  }
                                                : c
                                            )
                                          );
                                        }}
                                        className="w-12 border border-gray-300 rounded px-1 py-0.5 text-[11px]"
                                      />
                                      <input
                                        type="text"
                                        value={sc.label}
                                        onChange={(e) => {
                                          const lbl = e.target.value;
                                          setEditCategories((prev) =>
                                            prev.map((c, i) =>
                                              i === cIdx
                                                ? {
                                                    ...c,
                                                    criteria: c.criteria.map(
                                                      (cr, j) =>
                                                        j === kIdx
                                                          ? {
                                                              ...cr,
                                                              ratingScale:
                                                                cr.ratingScale.map(
                                                                  (item, idx) =>
                                                                    idx === sIdx
                                                                      ? {
                                                                          ...item,
                                                                          label:
                                                                            lbl,
                                                                        }
                                                                      : item
                                                                ),
                                                            }
                                                          : cr
                                                    ),
                                                  }
                                                : c
                                            )
                                          );
                                        }}
                                        className="flex-1 border border-gray-300 rounded px-1.5 py-0.5 text-[11px]"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditCategories((prev) =>
                                            prev.map((c, i) =>
                                              i === cIdx
                                                ? {
                                                    ...c,
                                                    criteria: c.criteria.map(
                                                      (cr, j) =>
                                                        j === kIdx
                                                          ? {
                                                              ...cr,
                                                              ratingScale:
                                                                cr.ratingScale.filter(
                                                                  (_, idx) =>
                                                                    idx !== sIdx
                                                                ),
                                                            }
                                                          : cr
                                                    ),
                                                  }
                                                : c
                                            )
                                          );
                                        }}
                                        className="text-red-500 hover:text-red-700 p-0.5"
                                      >
                                        <FaTrash size={10} />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setEditCategories((prev) =>
                              prev.map((c, i) =>
                                i === cIdx
                                  ? {
                                      ...c,
                                      criteria: [
                                        ...(c.criteria || []),
                                        {
                                          key: `crit_${Date.now()}_${
                                            c.criteria.length
                                          }`,
                                          titleBn: "",
                                          inputType:
                                            c.evaluationMode === "text"
                                              ? "text"
                                              : "scale",
                                          commentLabelBn: "",
                                        },
                                      ],
                                    }
                                  : c
                              )
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs text-indigo-600 hover:text-indigo-800 font-semibold"
                        >
                          <FaPlus size={10} />{" "}
                          {cat.evaluationMode === "text"
                            ? "মন্তব্যের বিষয় যোগ করুন"
                            : "সিলেকশন বিষয় যোগ করুন"}
                        </button>
                        {(cat.evaluationMode || "mixed") === "mixed" && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditCategories((prev) =>
                                prev.map((c, i) =>
                                  i === cIdx
                                    ? {
                                        ...c,
                                        criteria: [
                                          ...(c.criteria || []),
                                          {
                                            key: `comment_${Date.now()}_${
                                              c.criteria.length
                                            }`,
                                            titleBn: "",
                                            inputType: "text",
                                            commentLabelBn: "",
                                          },
                                        ],
                                      }
                                    : c
                                )
                              )
                            }
                            className="inline-flex items-center gap-1 text-xs text-amber-700 hover:text-amber-900 font-semibold"
                          >
                            <FaPlus size={10} /> মন্তব্যের বিষয় যোগ করুন
                          </button>
                        )}
                      </div>
                    </div>
                    )}
                  </div>
                  );
                })}
              </div>
            </div>

            <div className="px-4 sm:px-6 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-gray-200 bg-gray-50 flex items-center justify-end gap-2.5">
              <button
                onClick={() => setShowSettingsModal(false)}
                className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-100"
              >
                বাতিল
              </button>
              <button
                onClick={handleSaveSettings}
                disabled={savingSettings}
                className="flex-1 sm:flex-initial min-h-[44px] px-5 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50"
              >
                {savingSettings ? "সংরক্ষণ হচ্ছে..." : "সেটিংস সংরক্ষণ করুন"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default TeacherEvaluationPage;
