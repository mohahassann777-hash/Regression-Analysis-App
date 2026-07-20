"use strict";

const state = {
  fileName: "",
  headers: [],
  rows: [],
  numericColumns: [],
  filteredRows: [],
  currentPage: 1,
  rowsPerPage: 25,
  chart: null,
  lastAnalysis: null,
  toastTimer: null
};

const elements = {
  csvFile: document.getElementById("csvFile"),
  dropZone: document.getElementById("dropZone"),
  fileCard: document.getElementById("fileCard"),
  fileName: document.getElementById("fileName"),
  fileMeta: document.getElementById("fileMeta"),
  removeFile: document.getElementById("removeFile"),
  variablePanel: document.getElementById("variablePanel"),
  yVariable: document.getElementById("yVariable"),
  xVariables: document.getElementById("xVariables"),
  plotVariable: document.getElementById("plotVariable"),
  analyzeButton: document.getElementById("analyzeButton"),
  emptyState: document.getElementById("emptyState"),
  dashboard: document.getElementById("dashboard"),
  analysisTitle: document.getElementById("analysisTitle"),
  analysisSubtitle: document.getElementById("analysisSubtitle"),
  statCount: document.getElementById("statCount"),
  statMean: document.getElementById("statMean"),
  statMedian: document.getElementById("statMedian"),
  statMin: document.getElementById("statMin"),
  statMax: document.getElementById("statMax"),
  statStd: document.getElementById("statStd"),
  chartTitle: document.getElementById("chartTitle"),
  chartNote: document.getElementById("chartNote"),
  correlationLabel: document.getElementById("correlationLabel"),
  correlationValue: document.getElementById("correlationValue"),
  rSquaredValue: document.getElementById("rSquaredValue"),
  adjustedRSquaredValue: document.getElementById("adjustedRSquaredValue"),
  regressionEquation: document.getElementById("regressionEquation"),
  interpretationBox: document.getElementById("interpretationBox"),
  summaryCount: document.getElementById("summaryCount"),
  summaryTableBody: document.getElementById("summaryTableBody"),
  dataTableHead: document.getElementById("dataTableHead"),
  dataTableBody: document.getElementById("dataTableBody"),
  tableSearch: document.getElementById("tableSearch"),
  rowsPerPage: document.getElementById("rowsPerPage"),
  paginationInfo: document.getElementById("paginationInfo"),
  pageIndicator: document.getElementById("pageIndicator"),
  previousPage: document.getElementById("previousPage"),
  nextPage: document.getElementById("nextPage"),
  exportSummary: document.getElementById("exportSummary"),
  toast: document.getElementById("toast")
};

initializeEventListeners();

function initializeEventListeners() {
  elements.csvFile.addEventListener("change", event => {
    const [file] = event.target.files;
    if (file) handleFile(file);
  });

  ["dragenter", "dragover"].forEach(eventName => {
    elements.dropZone.addEventListener(eventName, event => {
      event.preventDefault();
      elements.dropZone.classList.add("is-dragging");
    });
  });

  ["dragleave", "drop"].forEach(eventName => {
    elements.dropZone.addEventListener(eventName, event => {
      event.preventDefault();
      elements.dropZone.classList.remove("is-dragging");
    });
  });

  elements.dropZone.addEventListener("drop", event => {
    const [file] = event.dataTransfer.files;
    if (file) handleFile(file);
  });

  elements.removeFile.addEventListener("click", resetApplication);
  elements.yVariable.addEventListener("change", handleVariableChange);
  elements.xVariables.addEventListener("change", handleXSelectionChange);
  elements.analyzeButton.addEventListener("click", runAnalysis);

  elements.tableSearch.addEventListener("input", () => {
    state.currentPage = 1;
    applyTableFilter();
  });

  elements.rowsPerPage.addEventListener("change", () => {
    state.rowsPerPage = Number(elements.rowsPerPage.value);
    state.currentPage = 1;
    renderDataTable();
  });

  elements.previousPage.addEventListener("click", () => {
    if (state.currentPage > 1) {
      state.currentPage -= 1;
      renderDataTable();
    }
  });

  elements.nextPage.addEventListener("click", () => {
    const totalPages = Math.max(1, Math.ceil(state.filteredRows.length / state.rowsPerPage));
    if (state.currentPage < totalPages) {
      state.currentPage += 1;
      renderDataTable();
    }
  });

  elements.exportSummary.addEventListener("click", downloadAnalysisSummary);
}

function handleFile(file) {
  const isCsv = file.name.toLowerCase().endsWith(".csv") || file.type === "text/csv";

  if (!isCsv) {
    showToast("Please choose a valid CSV file.", true);
    return;
  }

  const reader = new FileReader();

  reader.onload = event => {
    try {
      const parsed = parseCSV(String(event.target.result || ""));

      if (parsed.headers.length < 2 || parsed.rows.length === 0) {
        throw new Error("The CSV must contain a header row and at least one data row.");
      }

      const numericColumns = detectNumericColumns(parsed.headers, parsed.rows);

      if (numericColumns.length < 2) {
        throw new Error("At least two numeric columns are required for regression analysis.");
      }

      state.fileName = file.name;
      state.headers = parsed.headers;
      state.rows = parsed.rows;
      state.numericColumns = numericColumns;
      state.filteredRows = [...parsed.rows];
      state.currentPage = 1;
      state.lastAnalysis = null;

      updateFileUI(file);
      populateVariableControls();
      renderDataTableHeader();
      renderDataTable();
      enableVariablePanel();

      showToast(`${numericColumns.length} numeric columns detected.`);
    } catch (error) {
      resetApplication();
      showToast(error.message || "The CSV file could not be read.", true);
    }
  };

  reader.onerror = () => showToast("The selected file could not be read.", true);
  reader.readAsText(file);
}

function parseCSV(text) {
  const rows = [];
  let currentRow = [];
  let currentField = "";
  let insideQuotes = false;

  const normalizedText = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < normalizedText.length; index += 1) {
    const char = normalizedText[index];
    const nextChar = normalizedText[index + 1];

    if (char === '"') {
      if (insideQuotes && nextChar === '"') {
        currentField += '"';
        index += 1;
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (char === "," && !insideQuotes) {
      currentRow.push(currentField);
      currentField = "";
    } else if ((char === "\n" || char === "\r") && !insideQuotes) {
      if (char === "\r" && nextChar === "\n") index += 1;
      currentRow.push(currentField);
      currentField = "";

      if (currentRow.some(value => value.trim() !== "")) rows.push(currentRow);
      currentRow = [];
    } else {
      currentField += char;
    }
  }

  if (insideQuotes) {
    throw new Error("The CSV contains an unclosed quoted field.");
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    if (currentRow.some(value => value.trim() !== "")) rows.push(currentRow);
  }

  if (rows.length === 0) return { headers: [], rows: [] };

  const rawHeaders = rows.shift();
  const headers = makeUniqueHeaders(rawHeaders);
  const dataRows = rows.map(row => {
    const normalizedRow = Array.from({ length: headers.length }, (_, index) => row[index] ?? "");
    return normalizedRow;
  });

  return { headers, rows: dataRows };
}

function makeUniqueHeaders(rawHeaders) {
  const counts = new Map();

  return rawHeaders.map((header, index) => {
    const baseName = header.trim() || `Column ${index + 1}`;
    const count = (counts.get(baseName) || 0) + 1;
    counts.set(baseName, count);
    return count === 1 ? baseName : `${baseName} (${count})`;
  });
}

function detectNumericColumns(headers, rows) {
  return headers.reduce((numericColumns, header, columnIndex) => {
    const nonEmptyValues = rows
      .map(row => row[columnIndex])
      .filter(value => String(value ?? "").trim() !== "");

    const isNumeric = nonEmptyValues.length >= 2 && nonEmptyValues.every(value => parseNumericValue(value) !== null);

    if (isNumeric) {
      numericColumns.push({ name: header, index: columnIndex });
    }

    return numericColumns;
  }, []);
}

function parseNumericValue(value) {
  if (value === null || value === undefined) return null;

  let normalized = String(value).trim();
  if (normalized === "") return null;

  if (/^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(normalized)) {
    normalized = normalized.replace(/,/g, "");
  }

  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function updateFileUI(file) {
  elements.fileName.textContent = file.name;
  elements.fileMeta.textContent = `${formatFileSize(file.size)} • ${state.rows.length.toLocaleString()} rows • ${state.headers.length} columns`;
  elements.fileCard.classList.remove("is-hidden");
}

function populateVariableControls() {
  clearElement(elements.yVariable);
  clearElement(elements.xVariables);

  state.numericColumns.forEach(column => {
    elements.yVariable.add(new Option(column.name, String(column.index)));
    elements.xVariables.add(new Option(column.name, String(column.index)));
  });

  elements.yVariable.value = String(state.numericColumns[0].index);

  if (state.numericColumns.length > 1) {
    const defaultXIndex = state.numericColumns[1].index;
    const defaultOption = [...elements.xVariables.options].find(option => Number(option.value) === defaultXIndex);
    if (defaultOption) defaultOption.selected = true;
  }

  handleVariableChange();
}

function enableVariablePanel() {
  elements.variablePanel.classList.remove("disabled-panel");
  elements.yVariable.disabled = false;
  elements.xVariables.disabled = false;
  updateAnalyzeButtonState();
}

function handleVariableChange() {
  const yIndex = Number(elements.yVariable.value);

  [...elements.xVariables.options].forEach(option => {
    const isResponseVariable = Number(option.value) === yIndex;
    option.disabled = isResponseVariable;
    if (isResponseVariable) option.selected = false;
  });

  handleXSelectionChange();
}

function handleXSelectionChange() {
  const selectedXIndices = getSelectedXIndices();
  const previousPlotValue = elements.plotVariable.value;

  clearElement(elements.plotVariable);

  if (selectedXIndices.length === 0) {
    elements.plotVariable.add(new Option("Select at least one X variable", ""));
    elements.plotVariable.disabled = true;
  } else {
    selectedXIndices.forEach(index => {
      elements.plotVariable.add(new Option(state.headers[index], String(index)));
    });

    const stillAvailable = selectedXIndices.includes(Number(previousPlotValue));
    elements.plotVariable.value = stillAvailable ? previousPlotValue : String(selectedXIndices[0]);
    elements.plotVariable.disabled = false;
  }

  updateAnalyzeButtonState();
}

function updateAnalyzeButtonState() {
  const hasY = elements.yVariable.value !== "";
  const hasX = getSelectedXIndices().length > 0;
  elements.analyzeButton.disabled = !(hasY && hasX && state.rows.length > 0);
}

function getSelectedXIndices() {
  return [...elements.xVariables.selectedOptions]
    .filter(option => !option.disabled)
    .map(option => Number(option.value));
}

function runAnalysis() {
  try {
    const yIndex = Number(elements.yVariable.value);
    const xIndices = getSelectedXIndices();
    const plotXIndex = Number(elements.plotVariable.value);

    if (!Number.isInteger(yIndex) || xIndices.length === 0 || !Number.isInteger(plotXIndex)) {
      throw new Error("Select one response variable and at least one explanatory variable.");
    }

    const modelRows = buildCompleteCases(yIndex, xIndices);
    const parameterCount = xIndices.length + 1;

    if (modelRows.length <= parameterCount) {
      throw new Error(`At least ${parameterCount + 1} complete observations are required for this model.`);
    }

    const yValues = modelRows.map(item => item.y);
    const xMatrix = modelRows.map(item => [1, ...item.x]);
    const coefficients = multipleLinearRegression(xMatrix, yValues);
    const predictions = xMatrix.map(row => dotProduct(row, coefficients));
    const regressionMetrics = calculateRegressionMetrics(yValues, predictions, xIndices.length);

    const plotXPosition = xIndices.indexOf(plotXIndex);
    const plotXValues = modelRows.map(item => item.x[plotXPosition]);
    const correlation = pearsonCorrelation(plotXValues, yValues);
    const yStats = calculateDescriptiveStatistics(yValues);

    state.lastAnalysis = {
      yIndex,
      xIndices,
      plotXIndex,
      plotXPosition,
      modelRows,
      yValues,
      coefficients,
      predictions,
      correlation,
      regressionMetrics,
      yStats,
      createdAt: new Date()
    };

    renderDashboard(state.lastAnalysis);
    showToast("Regression analysis completed.");
  } catch (error) {
    showToast(error.message || "The regression model could not be calculated.", true);
  }
}

function buildCompleteCases(yIndex, xIndices) {
  return state.rows.reduce((completeCases, row, rowIndex) => {
    const y = parseNumericValue(row[yIndex]);
    const x = xIndices.map(index => parseNumericValue(row[index]));

    if (y !== null && x.every(value => value !== null)) {
      completeCases.push({ rowIndex, y, x });
    }

    return completeCases;
  }, []);
}

function multipleLinearRegression(xMatrix, yValues) {
  const transposedX = transpose(xMatrix);
  const xtx = multiplyMatrices(transposedX, xMatrix);
  const xty = multiplyMatrixVector(transposedX, yValues);
  return solveLinearSystem(xtx, xty);
}

function transpose(matrix) {
  return matrix[0].map((_, columnIndex) => matrix.map(row => row[columnIndex]));
}

function multiplyMatrices(matrixA, matrixB) {
  const result = Array.from({ length: matrixA.length }, () => Array(matrixB[0].length).fill(0));

  for (let row = 0; row < matrixA.length; row += 1) {
    for (let column = 0; column < matrixB[0].length; column += 1) {
      for (let index = 0; index < matrixB.length; index += 1) {
        result[row][column] += matrixA[row][index] * matrixB[index][column];
      }
    }
  }

  return result;
}

function multiplyMatrixVector(matrix, vector) {
  return matrix.map(row => row.reduce((sum, value, index) => sum + value * vector[index], 0));
}

function solveLinearSystem(matrix, vector) {
  const size = matrix.length;
  const augmented = matrix.map((row, index) => [...row, vector[index]]);
  const tolerance = 1e-12;

  for (let pivotColumn = 0; pivotColumn < size; pivotColumn += 1) {
    let pivotRow = pivotColumn;

    for (let row = pivotColumn + 1; row < size; row += 1) {
      if (Math.abs(augmented[row][pivotColumn]) > Math.abs(augmented[pivotRow][pivotColumn])) {
        pivotRow = row;
      }
    }

    if (Math.abs(augmented[pivotRow][pivotColumn]) < tolerance) {
      throw new Error("The regression matrix is singular. Remove duplicate or perfectly collinear explanatory variables.");
    }

    [augmented[pivotColumn], augmented[pivotRow]] = [augmented[pivotRow], augmented[pivotColumn]];

    const pivotValue = augmented[pivotColumn][pivotColumn];
    for (let column = pivotColumn; column <= size; column += 1) {
      augmented[pivotColumn][column] /= pivotValue;
    }

    for (let row = 0; row < size; row += 1) {
      if (row === pivotColumn) continue;

      const factor = augmented[row][pivotColumn];
      for (let column = pivotColumn; column <= size; column += 1) {
        augmented[row][column] -= factor * augmented[pivotColumn][column];
      }
    }
  }

  return augmented.map(row => row[size]);
}

function dotProduct(vectorA, vectorB) {
  return vectorA.reduce((sum, value, index) => sum + value * vectorB[index], 0);
}

function calculateRegressionMetrics(actual, predicted, numberOfPredictors) {
  const meanActual = mean(actual);
  const totalSumSquares = actual.reduce((sum, value) => sum + (value - meanActual) ** 2, 0);
  const residualSumSquares = actual.reduce((sum, value, index) => sum + (value - predicted[index]) ** 2, 0);
  const rSquared = totalSumSquares === 0 ? 1 : 1 - residualSumSquares / totalSumSquares;
  const denominator = actual.length - numberOfPredictors - 1;
  const adjustedRSquared = denominator > 0
    ? 1 - (1 - rSquared) * ((actual.length - 1) / denominator)
    : Number.NaN;

  return {
    totalSumSquares,
    residualSumSquares,
    rSquared,
    adjustedRSquared
  };
}

function pearsonCorrelation(xValues, yValues) {
  const meanX = mean(xValues);
  const meanY = mean(yValues);
  let numerator = 0;
  let sumSquaresX = 0;
  let sumSquaresY = 0;

  for (let index = 0; index < xValues.length; index += 1) {
    const xDifference = xValues[index] - meanX;
    const yDifference = yValues[index] - meanY;
    numerator += xDifference * yDifference;
    sumSquaresX += xDifference ** 2;
    sumSquaresY += yDifference ** 2;
  }

  const denominator = Math.sqrt(sumSquaresX * sumSquaresY);
  return denominator === 0 ? Number.NaN : numerator / denominator;
}

function calculateDescriptiveStatistics(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  const average = mean(sorted);
  const middle = Math.floor(count / 2);
  const median = count % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle];
  const variance = count > 1
    ? sorted.reduce((sum, value) => sum + (value - average) ** 2, 0) / (count - 1)
    : 0;

  return {
    count,
    mean: average,
    median,
    min: sorted[0],
    max: sorted[count - 1],
    standardDeviation: Math.sqrt(variance)
  };
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function renderDashboard(analysis) {
  const yName = state.headers[analysis.yIndex];
  const xNames = analysis.xIndices.map(index => state.headers[index]);
  const plotXName = state.headers[analysis.plotXIndex];

  elements.emptyState.classList.add("is-hidden");
  elements.dashboard.classList.remove("is-hidden");

  elements.analysisTitle.textContent = `${yName} regression model`;
  elements.analysisSubtitle.textContent = `${analysis.modelRows.length.toLocaleString()} complete observations • ${xNames.length} explanatory variable${xNames.length === 1 ? "" : "s"}`;

  elements.statCount.textContent = analysis.yStats.count.toLocaleString();
  elements.statMean.textContent = formatNumber(analysis.yStats.mean);
  elements.statMedian.textContent = formatNumber(analysis.yStats.median);
  elements.statMin.textContent = formatNumber(analysis.yStats.min);
  elements.statMax.textContent = formatNumber(analysis.yStats.max);
  elements.statStd.textContent = formatNumber(analysis.yStats.standardDeviation);

  const metricVariableLabels = document.querySelectorAll(".metric-variable");
  metricVariableLabels.forEach(element => {
    element.textContent = yName;
  });
  if (metricVariableLabels.length > 0) {
    metricVariableLabels[metricVariableLabels.length - 1].textContent = `${yName} • sample SD`;
  }

  elements.chartTitle.textContent = `${yName} vs. ${plotXName}`;
  elements.correlationLabel.textContent = `Correlation: ${plotXName} and ${yName}`;
  elements.correlationValue.textContent = Number.isFinite(analysis.correlation)
    ? formatNumber(analysis.correlation, 4)
    : "Undefined";
  elements.rSquaredValue.textContent = formatNumber(analysis.regressionMetrics.rSquared, 4);
  elements.adjustedRSquaredValue.textContent = Number.isFinite(analysis.regressionMetrics.adjustedRSquared)
    ? formatNumber(analysis.regressionMetrics.adjustedRSquared, 4)
    : "—";
  elements.regressionEquation.textContent = formatRegressionEquation(yName, xNames, analysis.coefficients);
  elements.interpretationBox.textContent = buildInterpretation(analysis, yName, plotXName, xNames.length);

  if (xNames.length > 1) {
    elements.chartNote.textContent = `The plotted regression line varies ${plotXName} while holding the other explanatory variables at their sample means.`;
    elements.chartNote.classList.remove("is-hidden");
  } else {
    elements.chartNote.classList.add("is-hidden");
  }

  renderSummaryTable(analysis);
  renderRegressionChart(analysis);

  window.setTimeout(() => {
    elements.dashboard.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 50);
}

function renderSummaryTable(analysis) {
  clearElement(elements.summaryTableBody);

  const variables = [
    { index: analysis.yIndex, role: "Response (Y)", roleClass: "role-y", values: analysis.yValues },
    ...analysis.xIndices.map((columnIndex, xPosition) => ({
      index: columnIndex,
      role: "Explanatory (X)",
      roleClass: "role-x",
      values: analysis.modelRows.map(item => item.x[xPosition])
    }))
  ];

  variables.forEach(variable => {
    const statistics = calculateDescriptiveStatistics(variable.values);
    const row = document.createElement("tr");

    appendCell(row, state.headers[variable.index]);

    const roleCell = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = `role-badge ${variable.roleClass}`;
    badge.textContent = variable.role;
    roleCell.appendChild(badge);
    row.appendChild(roleCell);

    appendCell(row, statistics.count.toLocaleString());
    appendCell(row, formatNumber(statistics.mean));
    appendCell(row, formatNumber(statistics.median));
    appendCell(row, formatNumber(statistics.min));
    appendCell(row, formatNumber(statistics.max));
    appendCell(row, formatNumber(statistics.standardDeviation));

    elements.summaryTableBody.appendChild(row);
  });

  elements.summaryCount.textContent = `${variables.length} selected variable${variables.length === 1 ? "" : "s"}`;
}

function renderRegressionChart(analysis) {
  if (typeof Chart === "undefined") {
    showToast("Chart.js could not be loaded. Check your internet connection and reload the page.", true);
    return;
  }

  if (state.chart) state.chart.destroy();

  const yName = state.headers[analysis.yIndex];
  const plotXName = state.headers[analysis.plotXIndex];
  const plotXValues = analysis.modelRows.map(item => item.x[analysis.plotXPosition]);
  const scatterData = analysis.modelRows.map((item, index) => ({
    x: plotXValues[index],
    y: item.y
  }));

  const xMinimum = Math.min(...plotXValues);
  const xMaximum = Math.max(...plotXValues);
  const otherMeans = analysis.xIndices.map((_, xPosition) => {
    return mean(analysis.modelRows.map(item => item.x[xPosition]));
  });

  const predictAtX = xValue => {
    const predictors = [...otherMeans];
    predictors[analysis.plotXPosition] = xValue;
    return analysis.coefficients[0] + predictors.reduce((sum, value, index) => {
      return sum + analysis.coefficients[index + 1] * value;
    }, 0);
  };

  const lineData = xMinimum === xMaximum
    ? [{ x: xMinimum, y: predictAtX(xMinimum) }]
    : [
        { x: xMinimum, y: predictAtX(xMinimum) },
        { x: xMaximum, y: predictAtX(xMaximum) }
      ];

  const context = document.getElementById("regressionChart").getContext("2d");

  state.chart = new Chart(context, {
    type: "scatter",
    data: {
      datasets: [
        {
          label: "Observed data",
          data: scatterData,
          backgroundColor: "rgba(32, 180, 134, 0.72)",
          borderColor: "rgba(19, 142, 106, 0.95)",
          pointRadius: 4,
          pointHoverRadius: 6,
          pointBorderWidth: 1
        },
        {
          type: "line",
          label: "Regression line",
          data: lineData,
          borderColor: "#6557ef",
          backgroundColor: "#6557ef",
          borderWidth: 3,
          pointRadius: 0,
          pointHoverRadius: 0,
          tension: 0,
          fill: false
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: "nearest",
        intersect: false
      },
      plugins: {
        legend: {
          display: true,
          position: "bottom",
          labels: {
            usePointStyle: true,
            boxWidth: 8,
            padding: 18,
            color: "#596174",
            font: { size: 11, weight: "600" }
          }
        },
        tooltip: {
          callbacks: {
            label(context) {
              return `${plotXName}: ${formatNumber(context.parsed.x)} | ${yName}: ${formatNumber(context.parsed.y)}`;
            }
          }
        }
      },
      scales: {
        x: {
          title: {
            display: true,
            text: plotXName,
            color: "#667085",
            font: { weight: "700" }
          },
          grid: { color: "rgba(148, 163, 184, 0.16)" },
          ticks: { color: "#7a8498", maxTicksLimit: 8 }
        },
        y: {
          title: {
            display: true,
            text: yName,
            color: "#667085",
            font: { weight: "700" }
          },
          grid: { color: "rgba(148, 163, 184, 0.16)" },
          ticks: { color: "#7a8498", maxTicksLimit: 8 }
        }
      }
    }
  });
}

function formatRegressionEquation(yName, xNames, coefficients) {
  let equation = `${yName} = ${formatNumber(coefficients[0], 5)}`;

  xNames.forEach((name, index) => {
    const coefficient = coefficients[index + 1];
    const sign = coefficient >= 0 ? "+" : "−";
    equation += ` ${sign} ${formatNumber(Math.abs(coefficient), 5)}·${name}`;
  });

  return equation;
}

function buildInterpretation(analysis, yName, plotXName, predictorCount) {
  const rSquaredPercent = Math.max(0, analysis.regressionMetrics.rSquared * 100);
  const correlationText = describeCorrelation(analysis.correlation);
  const modelType = predictorCount === 1 ? "simple linear regression" : "multiple linear regression";

  return `This ${modelType} explains approximately ${formatNumber(rSquaredPercent, 1)}% of the observed variation in ${yName}. ` +
    `The pairwise relationship between ${plotXName} and ${yName} is ${correlationText}. ` +
    `These results describe association in the uploaded data and do not, by themselves, establish causation.`;
}

function describeCorrelation(correlation) {
  if (!Number.isFinite(correlation)) return "undefined because one variable has no variation";

  const magnitude = Math.abs(correlation);
  const direction = correlation >= 0 ? "positive" : "negative";
  let strength = "very weak";

  if (magnitude >= 0.8) strength = "very strong";
  else if (magnitude >= 0.6) strength = "strong";
  else if (magnitude >= 0.4) strength = "moderate";
  else if (magnitude >= 0.2) strength = "weak";

  return `${strength} and ${direction} (r = ${formatNumber(correlation, 3)})`;
}

function renderDataTableHeader() {
  clearElement(elements.dataTableHead);
  const headerRow = document.createElement("tr");

  state.headers.forEach(header => {
    const th = document.createElement("th");
    th.textContent = header;
    headerRow.appendChild(th);
  });

  elements.dataTableHead.appendChild(headerRow);
}

function applyTableFilter() {
  const query = elements.tableSearch.value.trim().toLowerCase();

  state.filteredRows = query === ""
    ? [...state.rows]
    : state.rows.filter(row => row.some(value => String(value ?? "").toLowerCase().includes(query)));

  renderDataTable();
}

function renderDataTable() {
  clearElement(elements.dataTableBody);

  const totalRows = state.filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / state.rowsPerPage));
  state.currentPage = Math.min(state.currentPage, totalPages);

  const startIndex = (state.currentPage - 1) * state.rowsPerPage;
  const endIndex = Math.min(startIndex + state.rowsPerPage, totalRows);
  const pageRows = state.filteredRows.slice(startIndex, endIndex);

  if (pageRows.length === 0) {
    const emptyRow = document.createElement("tr");
    const emptyCell = document.createElement("td");
    emptyCell.colSpan = Math.max(1, state.headers.length);
    emptyCell.textContent = "No matching rows found.";
    emptyCell.style.textAlign = "center";
    emptyCell.style.padding = "30px";
    emptyCell.style.color = "#667085";
    emptyRow.appendChild(emptyCell);
    elements.dataTableBody.appendChild(emptyRow);
  } else {
    pageRows.forEach(rowData => {
      const row = document.createElement("tr");
      state.headers.forEach((_, columnIndex) => appendCell(row, rowData[columnIndex] ?? ""));
      elements.dataTableBody.appendChild(row);
    });
  }

  elements.paginationInfo.textContent = totalRows === 0
    ? "0 rows"
    : `Showing ${(startIndex + 1).toLocaleString()}–${endIndex.toLocaleString()} of ${totalRows.toLocaleString()} rows`;
  elements.pageIndicator.textContent = `Page ${state.currentPage} of ${totalPages}`;
  elements.previousPage.disabled = state.currentPage <= 1;
  elements.nextPage.disabled = state.currentPage >= totalPages;
}

function appendCell(row, value) {
  const cell = document.createElement("td");
  cell.textContent = value;
  cell.title = String(value);
  row.appendChild(cell);
}

function downloadAnalysisSummary() {
  if (!state.lastAnalysis) {
    showToast("Run an analysis before downloading the summary.", true);
    return;
  }

  const analysis = state.lastAnalysis;
  const yName = state.headers[analysis.yIndex];
  const xNames = analysis.xIndices.map(index => state.headers[index]);
  const plotXName = state.headers[analysis.plotXIndex];

  const lines = [
    "StatVision - Regression Analysis Summary",
    `Generated: ${analysis.createdAt.toLocaleString()}`,
    `Source file: ${state.fileName}`,
    "",
    `Response variable (Y): ${yName}`,
    `Explanatory variables (X): ${xNames.join(", ")}`,
    `Complete observations: ${analysis.modelRows.length}`,
    "",
    `Mean (${yName}): ${formatNumber(analysis.yStats.mean, 6)}`,
    `Median (${yName}): ${formatNumber(analysis.yStats.median, 6)}`,
    `Minimum (${yName}): ${formatNumber(analysis.yStats.min, 6)}`,
    `Maximum (${yName}): ${formatNumber(analysis.yStats.max, 6)}`,
    `Standard deviation (${yName}): ${formatNumber(analysis.yStats.standardDeviation, 6)}`,
    "",
    `Correlation (${plotXName}, ${yName}): ${formatNumber(analysis.correlation, 6)}`,
    `R-squared: ${formatNumber(analysis.regressionMetrics.rSquared, 6)}`,
    `Adjusted R-squared: ${formatNumber(analysis.regressionMetrics.adjustedRSquared, 6)}`,
    `Regression equation: ${formatRegressionEquation(yName, xNames, analysis.coefficients)}`,
    "",
    buildInterpretation(analysis, yName, plotXName, xNames.length)
  ];

  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "statvision-regression-summary.txt";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function resetApplication() {
  state.fileName = "";
  state.headers = [];
  state.rows = [];
  state.numericColumns = [];
  state.filteredRows = [];
  state.currentPage = 1;
  state.lastAnalysis = null;

  if (state.chart) {
    state.chart.destroy();
    state.chart = null;
  }

  elements.csvFile.value = "";
  elements.fileCard.classList.add("is-hidden");
  elements.variablePanel.classList.add("disabled-panel");
  elements.yVariable.disabled = true;
  elements.xVariables.disabled = true;
  elements.plotVariable.disabled = true;
  elements.analyzeButton.disabled = true;
  elements.tableSearch.value = "";
  elements.emptyState.classList.remove("is-hidden");
  elements.dashboard.classList.add("is-hidden");

  clearElement(elements.yVariable);
  elements.yVariable.add(new Option("Upload a CSV first", ""));
  clearElement(elements.xVariables);
  clearElement(elements.plotVariable);
  elements.plotVariable.add(new Option("Select at least one X variable", ""));
  clearElement(elements.dataTableHead);
  clearElement(elements.dataTableBody);
}

function clearElement(element) {
  while (element.firstChild) element.removeChild(element.firstChild);
}

function formatNumber(value, maximumFractionDigits = 3) {
  if (!Number.isFinite(value)) return "—";

  const absoluteValue = Math.abs(value);

  if ((absoluteValue > 0 && absoluteValue < 0.0001) || absoluteValue >= 1e9) {
    return value.toExponential(Math.min(maximumFractionDigits, 4));
  }

  return new Intl.NumberFormat(undefined, {
    maximumFractionDigits,
    minimumFractionDigits: 0
  }).format(value);
}

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

function showToast(message, isError = false) {
  window.clearTimeout(state.toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.toggle("error", isError);
  elements.toast.classList.add("show");

  state.toastTimer = window.setTimeout(() => {
    elements.toast.classList.remove("show");
  }, 3800);
}
