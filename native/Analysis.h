#pragma once
#include <vector>
#include <string>
#include <limits>

namespace dam {
constexpr double NaN = std::numeric_limits<double>::quiet_NaN();
struct Config {
    int train = 1000;
    int maxOrder = 30;
    int horizon = 5;
    double period = 365.0;
    bool seasonal = true;
};
struct Metrics {
    int count = 0;
    double rmse = NaN, mae = NaN, bias = NaN, maximum = NaN;
};
struct Candidate {
    int order = 0;
    double aic = NaN, bic = NaN;
};
struct ForecastScore {
    int horizon = 1;
    Metrics naive, trend, ar;
};
struct Diagnostics {
    double q = NaN, pvalue = NaN;
    int lags = 0, degrees = 0;
};
struct Result {
    Config config;
    int order = 0, commonHoldback = 0, commonOrigins = 0;
    std::vector<double> beta, phi;
    std::vector<double> deterministic, trend, seasonal, remainder;
    std::vector<double> fitted, innovations, acf, pacf, innovationAcf;
    std::vector<Candidate> candidates;
    std::vector<std::vector<double>> rolling; // [h-1][target index], common forecast origins
    std::vector<double> fixed, fixedLower, fixedUpper;
    std::vector<ForecastScore> scores;
    Metrics fitMetrics, fixedMetrics;
    Diagnostics diagnostic;
    std::vector<std::string> notes;
};
std::vector<double> leastSquares(std::vector<std::vector<double>> a, std::vector<double> b);
std::vector<double> acf(const std::vector<double> &x, int lags);
std::vector<double> pacf(const std::vector<double> &correlations);
Metrics metrics(const std::vector<double> &observed, const std::vector<double> &predicted);
double deterministicAt(const std::vector<double> &beta, double t, double period, bool seasonal);
std::vector<double> forecastResidual(const std::vector<double> &history, const std::vector<double> &phi,
                                     int steps);
Result analyze(const std::vector<double> &y, Config config);
} // namespace dam
