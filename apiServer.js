import express from "express";
import cors from "cors";
import multer from "multer";
import XLSX from "xlsx";
import fs from "fs";
import mammoth from "mammoth";
//import pdfParse from "pdf-parse";
import OpenAI from "openai";
import 'dotenv/config';

const app = express();
app.use(cors());

const upload = multer({ dest: "uploads/" });

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

app.use(express.static("public"));


// ---------- Extract text ----------
async function extractText(file) {

  /*
  if (file.mimetype === "application/pdf") {
    const data = fs.readFileSync(file.path);
    const parsed = await pdfParse(data);
    return parsed.text;
  }
  */

  if (file.mimetype.includes("word")) {
    const result = await mammoth.extractRawText({ path: file.path });
    return result.value;
  }

  return fs.readFileSync(file.path, "utf8");
}


// ---------- MARK ----------
app.post("/mark", upload.fields([
  { name: "rubric" },
  { name: "assignment" }
]), async (req, res) => {

console.log("Received files:", req.files);
const rubricFile = req.files.rubric[0];
const assignmentFile = req.files.assignment[0];

// Parse Excel rubric
const workbook = XLSX.readFile(rubricFile.path);
const sheet = workbook.Sheets[workbook.SheetNames[0]];
const rubric = XLSX.utils.sheet_to_json(sheet);

// Extract assignment text
const assignmentText = await extractText(assignmentFile);

const prompt = `Mark the assignment based on the marking rubric.

Rubric: ${JSON.stringify(rubric, null, 2)}

Student Assignment:
${assignmentText}

Generate the output in strict JSON format.

JSON Output Format:
[
  {
    "Criterion": "...",
    "Max_marks": 10,
    "Student_marks": 7,
    "Feedback": "..."
  }
]

Do not include total marks or subtotal.`;

  const completion = await openai.chat.completions.create({
    model: "gpt-4.1",
    messages: [{ role: "user", content: prompt }]
  });

  const resultText = completion.choices[0].message.content;

  console.log("RAW GPT OUTPUT:\n", resultText);
  
  const results = JSON.parse(resultText);

  // ---------- Write marked Excel ----------
  const outputSheet = XLSX.utils.json_to_sheet(results);

  const outWB = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(outWB, outputSheet, "Marks");

  const outputFile = "uploads/marked.xlsx";
  XLSX.writeFile(outWB, outputFile);

  res.download(outputFile);
});

app.listen(3000, () => {
  console.log("Server running at http://localhost:3000");
});
