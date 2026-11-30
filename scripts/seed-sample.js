/*
 * Sample data for trying out the app.
 *
 *   npm run seed:sample          adds the sample data (only adds, never changes existing entries)
 *   npm run seed:sample:remove   removes the sample entries, patients, doctors and payments
 *
 * Any database other than localhost also needs --live, so a live database is never touched by accident.
 * Titles, groups, sample types and tests stay after --remove, because they are useful lists.
 * Check every test's MRP and normal range with the lab before using them for real reports.
 * Mobile numbers start with 555 on purpose: they cannot reach a real person on WhatsApp.
 */
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import { connectDB } from "../src/config/db.js";
import Title from "../src/modules/titles/title.model.js";
import Doctor from "../src/modules/doctors/doctor.model.js";
import Test from "../src/modules/tests/test.model.js";
import Report, { Patient } from "../src/modules/reports/report.model.js";
import CommissionPayment from "../src/modules/accounts/commissionPayment.model.js";
import "../src/modules/masters/masters.routes.js";
import { getSettings } from "../src/modules/settings/settings.routes.js";
import { changesBetween, detailsOf, flagFor, moneyFor, rangeFields, statusFor } from "../src/modules/reports/report.logic.js";

const MARK = "Sample data";
const PAYMENT_NOTE = "Sample payment";
const SAMPLE_CLINIC = /\(Sample\)$/;
const SAMPLE_MOBILE = /^55500\d{5}$/;
const ENTRIES = 72;
const DAYS_BACK = 45;
const CI = { locale: "en", strength: 2 };

const TITLES = [["Mr", "Male"], ["Mrs", "Female"], ["Miss", "Female"], ["Master", "Male"], ["Baby", ""], ["Dr", ""]];
const GROUPS = ["HEMATOLOGY", "SEROLOGY", "BIOCHEMISTRY", "URINE EXAMINATION", "CLINICAL PATHOLOGY"];
const SAMPLES = ["Blood", "Serum", "Urine", "Stool", "Sputum"];

const DOCTORS = [
  ["Dr. A. K. Sharma", "5550100001", "Sharma Clinic (Sample)", 40],
  ["Dr. Neha Gupta", "5550100002", "Gupta Nursing Home (Sample)", 50],
  ["Dr. R. P. Yadav", "5550100003", "Yadav Hospital (Sample)", 30],
  ["Dr. S. Khan", "5550100004", "City Care (Sample)", 35],
  ["Dr. Vikas Pandey", "5550100005", "Pandey Child Care (Sample)", 25],
];

// who: range; a range with only `text` has no high/low check
const all = (min, max, text = "") => [{ who: "All", min, max, text }];
const mf = (mMin, mMax, fMin, fMax) => [{ who: "Male", min: mMin, max: mMax }, { who: "Female", min: fMin, max: fMax }];
const v = (name, unit, ranges = [], defaultValue = "") => ({ name, unit, ranges, defaultValue });
const h = (name) => ({ name, type: "heading", bold: true });
const NIL = "NIL";

const TESTS = [
  { group: "HEMATOLOGY", name: "Complete Blood Count (CBC)", shortName: "CBC", mrp: 300, cost: 90, method: "Automated cell counter", parameters: [
    v("Haemoglobin", "g/dL", [...mf(13, 17, 12, 15), { who: "Child", min: 11, max: 14 }]),
    v("Total Leucocyte Count", "/cumm", all(4000, 11000)),
    h("Differential Count"),
    v("Neutrophils", "%", all(40, 70)), v("Lymphocytes", "%", all(20, 45)), v("Monocytes", "%", all(2, 10)), v("Eosinophils", "%", all(1, 6)),
    v("Platelet Count", "lakh/cumm", all(1.5, 4.5)),
  ] },
  { group: "HEMATOLOGY", name: "Haemoglobin", shortName: "Hb", mrp: 80, cost: 20, method: "Colorimetric", parameters: [v("Haemoglobin", "g/dL", mf(13, 17, 12, 15))] },
  { group: "HEMATOLOGY", name: "ESR", shortName: "ESR", mrp: 80, cost: 20, method: "Westergren", parameters: [v("ESR (1st hour)", "mm", mf(0, 15, 0, 20))] },
  { group: "HEMATOLOGY", name: "Blood Group", shortName: "BG", mrp: 100, cost: 30, method: "Slide agglutination", parameters: [v("ABO Group", ""), v("Rh Factor", "")] },
  { group: "SEROLOGY", name: "Widal Test", shortName: "Widal", mrp: 150, cost: 40, method: "Slide agglutination", notes: "A significant titre should be read together with clinical findings.", parameters: [
    v("S. Typhi O", "", [], "NEGATIVE"), v("S. Typhi H", "", [], "NEGATIVE"), v("S. Paratyphi AH", "", [], "NEGATIVE"), v("S. Paratyphi BH", "", [], "NEGATIVE"),
  ] },
  { group: "SEROLOGY", name: "Malaria Antigen", shortName: "MP", mrp: 250, cost: 80, method: "Rapid card", parameters: [v("P. Falciparum", "", [], "NEGATIVE"), v("P. Vivax", "", [], "NEGATIVE")] },
  { group: "SEROLOGY", name: "Dengue NS1 Antigen", shortName: "Dengue", mrp: 600, cost: 220, method: "Rapid card", parameters: [v("NS1 Antigen", "", [], "NEGATIVE")] },
  { group: "SEROLOGY", name: "HBsAg", shortName: "HBsAg", mrp: 200, cost: 60, method: "Rapid card", parameters: [v("HBsAg", "", [], "NON REACTIVE")] },
  { group: "SEROLOGY", name: "CRP", shortName: "CRP", mrp: 350, cost: 120, method: "Latex agglutination", parameters: [v("C-Reactive Protein", "mg/L", all(0, 6))] },
  { group: "BIOCHEMISTRY", name: "Blood Sugar Fasting", shortName: "FBS", mrp: 60, cost: 15, method: "GOD-POD", parameters: [v("Glucose Fasting", "mg/dL", all(70, 110))] },
  { group: "BIOCHEMISTRY", name: "Blood Sugar PP", shortName: "PPBS", mrp: 60, cost: 15, method: "GOD-POD", parameters: [v("Glucose PP", "mg/dL", all(80, 140))] },
  { group: "BIOCHEMISTRY", name: "Blood Sugar Random", shortName: "RBS", mrp: 60, cost: 15, method: "GOD-POD", parameters: [v("Glucose Random", "mg/dL", all(70, 140))] },
  { group: "BIOCHEMISTRY", name: "HbA1c", shortName: "HbA1c", mrp: 500, cost: 200, method: "Immunoturbidimetry", notes: "Below 5.7 normal, 5.7 to 6.4 prediabetes, 6.5 and above diabetes.", parameters: [v("HbA1c", "%", all(4, 5.6))] },
  { group: "BIOCHEMISTRY", name: "Liver Function Test (LFT)", shortName: "LFT", mrp: 600, cost: 200, method: "Semi auto analyser", parameters: [
    v("Bilirubin Total", "mg/dL", all(0.2, 1.2)), v("Bilirubin Direct", "mg/dL", all(0, 0.3)), v("SGOT", "U/L", all(5, 40)), v("SGPT", "U/L", all(5, 41)), v("Alkaline Phosphatase", "U/L", all(40, 130)),
  ] },
  { group: "BIOCHEMISTRY", name: "Kidney Function Test (KFT)", shortName: "KFT", mrp: 550, cost: 180, method: "Semi auto analyser", parameters: [
    v("Blood Urea", "mg/dL", all(15, 45)), v("Serum Creatinine", "mg/dL", mf(0.7, 1.3, 0.6, 1.1)), v("Uric Acid", "mg/dL", mf(3.5, 7.2, 2.6, 6)),
  ] },
  { group: "BIOCHEMISTRY", name: "Lipid Profile", shortName: "Lipid", mrp: 600, cost: 220, method: "Enzymatic", parameters: [
    v("Total Cholesterol", "mg/dL", all(120, 200)), v("Triglycerides", "mg/dL", all(40, 150)), v("HDL Cholesterol", "mg/dL", all(40, 60)), v("LDL Cholesterol", "mg/dL", all(50, 130)),
  ] },
  { group: "BIOCHEMISTRY", name: "Thyroid Profile (T3 T4 TSH)", shortName: "TFT", mrp: 700, cost: 280, method: "CLIA", parameters: [v("T3", "ng/mL", all(0.8, 2)), v("T4", "ug/dL", all(5, 12)), v("TSH", "uIU/mL", all(0.4, 4.5))] },
  { group: "URINE EXAMINATION", name: "Urine Routine", shortName: "Urine R/M", mrp: 100, cost: 25, method: "Strip and microscopy", parameters: [
    h("Physical"),
    v("Colour", "", [], "Pale Yellow"), v("Appearance", "", [], "Clear"),
    h("Chemical"),
    v("Albumin", "", [], NIL), v("Sugar", "", [], NIL),
    h("Microscopic"),
    v("Pus Cells", "/hpf", [{ who: "All", min: null, max: null, text: "0-5" }], "2-3"), v("RBC", "/hpf", [], NIL),
  ] },
  { group: "CLINICAL PATHOLOGY", name: "Stool Routine", shortName: "Stool R/M", mrp: 120, cost: 30, method: "Microscopy", parameters: [v("Colour", "", [], "Brown"), v("Consistency", "", [], "Semi Solid"), v("Ova", "", [], NIL), v("Cyst", "", [], NIL)] },
];

const PACKS = [
  { sample: "Blood", tests: ["Complete Blood Count (CBC)", "Widal Test", "Malaria Antigen"] },
  { sample: "Blood", tests: ["Complete Blood Count (CBC)", "ESR"] },
  { sample: "Blood", tests: ["Blood Sugar Fasting", "Blood Sugar PP", "HbA1c"] },
  { sample: "Serum", tests: ["Liver Function Test (LFT)", "Kidney Function Test (KFT)"] },
  { sample: "Serum", tests: ["Lipid Profile", "Thyroid Profile (T3 T4 TSH)"] },
  { sample: "Urine", tests: ["Urine Routine"] },
  { sample: "Stool", tests: ["Stool Routine"] },
  { sample: "Blood", tests: ["Dengue NS1 Antigen", "Complete Blood Count (CBC)"] },
  { sample: "Blood", tests: ["Blood Sugar Random", "Haemoglobin"] },
  { sample: "Blood", tests: ["HBsAg", "Blood Group", "Haemoglobin"] },
  { sample: "Serum", tests: ["CRP", "Complete Blood Count (CBC)"] },
];

const PEOPLE = [
  ["Mr", "Ramesh Kumar", 45, "Years", "Male"], ["Mrs", "Sunita Devi", 38, "Years", "Female"], ["Mr", "Mohd Salim", 52, "Years", "Male"], ["Miss", "Priya Singh", 22, "Years", "Female"],
  ["Master", "Aarav Maurya", 8, "Years", "Male"], ["Baby", "Anaya Patel", 9, "Months", "Female"], ["Mrs", "Geeta Yadav", 61, "Years", "Female"], ["Mr", "Santosh Gupta", 33, "Years", "Male"],
  ["Mr", "Rajendra Prasad", 67, "Years", "Male"], ["Mrs", "Kiran Verma", 29, "Years", "Female"], ["Miss", "Pooja Kushwaha", 19, "Years", "Female"], ["Master", "Rohan Bind", 11, "Years", "Male"],
  ["Mr", "Dinesh Chauhan", 41, "Years", "Male"], ["Mrs", "Shabana Bano", 35, "Years", "Female"], ["Baby", "Krishna Kol", 20, "Days", "Male"], ["Mr", "Ashok Tiwari", 58, "Years", "Male"],
  ["Mrs", "Meena Jaiswal", 47, "Years", "Female"], ["Mr", "Vijay Pal", 26, "Years", "Male"], ["Miss", "Neelam Soni", 24, "Years", "Female"], ["Mr", "Anil Mishra", 50, "Years", "Male"],
  ["Mrs", "Rekha Shukla", 55, "Years", "Female"], ["Dr", "Alok Srivastava", 44, "Years", "Male"], ["Mr", "Suresh Paswan", 36, "Years", "Male"], ["Mrs", "Lalita Dubey", 72, "Years", "Female"],
];

const FREE_TEXT = { "ABO Group": ["A", "B", "O", "AB"], "Rh Factor": ["Positive", "Positive", "Positive", "Negative"] };

// Same numbers every run, so a problem seen once can be seen again
let seed = 20261110;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = (list) => list[Math.floor(rnd() * list.length)];
const tens = (n) => Math.round(n / 10) * 10;

function dateBefore(days) {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000 - days * 86400 * 1000);
  return ist.toISOString().slice(0, 10);
}

function resultFor(param) {
  if (param.type === "heading") return "";
  if (FREE_TEXT[param.name]) return pick(FREE_TEXT[param.name]);
  if (param.min === null || param.max === null) return param.result;
  const roll = rnd();
  let value = param.min + (0.1 + rnd() * 0.8) * (param.max - param.min);
  if (roll < 0.1) value = param.max * 1.25 + 0.1; // high
  else if (roll < 0.18 && param.min > 0) value = param.min * 0.8; // low
  return param.max >= 100 ? String(Math.round(value)) : String(Math.round(value * 10) / 10);
}

async function addMissing(Model, rows, match) {
  let added = 0;
  for (const row of rows) {
    if (await Model.findOne(match(row)).collation(CI)) continue;
    await Model.create(row);
    added += 1;
  }
  return added;
}

function billInput(index, gross, share, hasDoctor, basic) {
  const kind = index % 6;
  const extra = kind === 4 ? 100 : 0; // home collection
  const total = gross + extra;
  const input = { extra, extraNote: extra ? "Home collection" : "", discount: 0, doctorDiscount: 0, labDiscount: 0 };
  if (kind === 1 && !hasDoctor) input.discount = tens(basic * 0.1);
  if (kind === 1 && hasDoctor) input.doctorDiscount = Math.min(tens(share * 0.2), share);
  if (kind === 2 && hasDoctor) input.labDiscount = Math.max(0, Math.min(50, tens((gross - share) * 0.2)));
  const payable = total - input.discount - input.doctorDiscount - input.labDiscount;
  input.received = kind === 3 ? tens(payable * 0.5) : kind === 5 ? 0 : payable; // partial, unpaid, full
  return input;
}

async function add() {
  if (await Report.exists({ "history.action": MARK })) {
    console.log("Sample data is already added. Run seed:sample:remove first to add it again.");
    return;
  }
  const settings = await getSettings();
  const Master = mongoose.model("Master");

  const newTitles = await addMissing(Title, TITLES.map(([name, gender]) => ({ name, gender })), ({ name }) => ({ name }));
  const newGroups = await addMissing(Master, GROUPS.map((name) => ({ kind: "group", name })), ({ kind, name }) => ({ kind, name }));
  const newSamples = await addMissing(Master, SAMPLES.map((name) => ({ kind: "sample", name })), ({ kind, name }) => ({ kind, name }));
  const newTests = await addMissing(Test, TESTS, ({ name }) => ({ name }));

  const doctors = await Doctor.insertMany(DOCTORS.map(([name, phone, clinic, commissionPercent]) => ({ name, phone, clinic, commissionPercent })));

  const testByName = new Map();
  for (const { name } of TESTS) testByName.set(name, await Test.findOne({ name }).collation(CI).lean());

  const patients = [];
  for (const [i, [title, name, age, ageType, gender]] of PEOPLE.entries()) {
    const info = { title, name, mobile: `55500${String(i + 1).padStart(5, "0")}`, age, ageType, gender };
    patients.push({ id: (await Patient.create(info))._id, info });
  }

  const last = await Report.findOne().sort({ labNo: -1 }).select("labNo");
  let labNo = Math.max((last?.labNo ?? 0) + 1, settings.startLabNo);
  const earned = new Map();

  for (let i = 0; i < ENTRIES; i += 1) {
    const daysAgo = Math.round(((ENTRIES - 1 - i) / (ENTRIES - 1)) * DAYS_BACK);
    const person = patients[i % patients.length]; // the list repeats, so some patients have more than one visit
    const doctor = i % 3 === 0 ? null : pick(doctors);
    const pack = pick(PACKS);
    const masters = pack.tests.map((name) => testByName.get(name));

    const complete = daysAgo > 1 ? rnd() < 0.9 : rnd() < 0.3;
    const tests = masters.map((m) => ({
      test: m._id, group: m.group, name: m.name, printHeading: m.printHeading, mrp: m.mrp, method: m.method, notes: m.notes,
      params: m.parameters.map((p) => {
        const param = { paramId: String(p._id), name: p.name, unit: p.unit, type: p.type, bold: p.bold, ...rangeFields(p, person.info), result: p.type === "heading" ? "" : p.defaultValue, flag: "" };
        if (complete) {
          param.result = resultFor(param);
          param.flag = flagFor(param.result, param.min, param.max);
        }
        return param;
      }),
    }));

    const basic = masters.reduce((sum, m) => sum + m.mrp, 0);
    const percent = doctor?.commissionPercent ?? 0;
    const { discountBase, commissionBase } = settings;
    const input = billInput(i, basic, Math.round((basic * percent) / 100), Boolean(doctor), basic);
    const { bill, commission } = moneyFor({ ...input, basic, hasDoctor: Boolean(doctor), discountBase, commissionBase, percent });

    const report = new Report({
      labNo, date: dateBefore(daysAgo), patient: person.id, patientInfo: person.info, doctor: doctor?._id ?? null, doctorName: doctor?.name ?? "Self",
      sampleType: pack.sample, tests, bill: { ...bill, extraNote: input.extraNote }, commission, resultsSaved: complete, status: statusFor(complete, tests),
    });
    report.history.push({ action: MARK, changes: [] }, { action: "Patient added", changes: changesBetween(null, detailsOf(report)) });
    await report.save();
    labNo += 1;
    if (doctor) earned.set(String(doctor._id), (earned.get(String(doctor._id)) ?? 0) + commission.amount);
  }

  // Doctor Account: paid in full, part paid, and nothing paid
  const share = [1, 0.5, 0.5, 0, 0];
  const payments = doctors.map((d, i) => ({ doctor: d._id, date: dateBefore(3 + i), amount: Math.floor((earned.get(String(d._id)) ?? 0) * share[i]), mode: ["Cash", "UPI", "Bank"][i % 3], note: PAYMENT_NOTE })).filter((p) => p.amount > 0);
  await CommissionPayment.insertMany(payments);

  console.log(`Added: ${ENTRIES} entries, ${patients.length} patients, ${doctors.length} doctors, ${payments.length} doctor payments.`);
  console.log(`New in lists: ${newTitles} titles, ${newGroups} groups, ${newSamples} sample types, ${newTests} tests.`);
}

async function remove() {
  const removedReports = await Report.deleteMany({ "history.action": MARK });

  let removedPatients = 0;
  for (const patient of await Patient.find({ mobile: SAMPLE_MOBILE }).select("_id")) {
    if (await Report.exists({ patient: patient._id })) continue;
    await patient.deleteOne();
    removedPatients += 1;
  }

  const payments = await CommissionPayment.deleteMany({ note: PAYMENT_NOTE });
  let removedDoctors = 0;
  for (const doctor of await Doctor.find({ clinic: SAMPLE_CLINIC })) {
    if (await Report.exists({ doctor: doctor._id })) continue;
    await doctor.deleteOne();
    removedDoctors += 1;
  }
  console.log(`Removed: ${removedReports.deletedCount} entries, ${removedPatients} patients, ${removedDoctors} doctors, ${payments.deletedCount} doctor payments.`);
}

const args = process.argv.slice(2);
const isLocal = /^mongodb:\/\/([^@/]*@)?(localhost|127\.0\.0\.1)[:/]/.test(env.mongoUri);
if (!isLocal && !args.includes("--live")) {
  console.error("This is not a local database. Add --live if you really want to change it.");
  process.exit(1);
}

await connectDB();
try {
  await (args.includes("--remove") ? remove() : add());
} finally {
  await mongoose.disconnect();
}
