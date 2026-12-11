// Cambridge International A Level Further Mathematics 9231, syllabus for examination from 2020 (Papers 1 to 4), as chapters,
// subtopics and concepts. Chapter order follows the syllabus; concepts are written as things a question asks a student to do.
// Append-only: see ./types.ts.
import { buildPaper, type SubjectSyllabus } from "./types";

export const SYLLABUS_9231: SubjectSyllabus = {
  code: "9231",
  edition: "for examination from 2020",
  firstYear: 2020,
  papers: [
    buildPaper("9231", "1", "Further Pure Mathematics 1", 120, 75, [
      ["Roots of polynomial equations", 2, 2, [
        ["Roots and coefficients", ["Relate the roots of a quadratic, cubic or quartic to its coefficients", "Evaluate symmetric functions of the roots, such as α² + β² + γ²"]],
        ["Transforming equations", ["Use a substitution to form an equation whose roots are related to the original roots"]],
        ["Sums of powers", ["Find sums of powers of the roots using the equation as a recurrence, Sₙ₊₁ in terms of earlier sums"]],
      ]],
      ["Rational functions and graphs", 2, 2, [
        ["Asymptotes", ["Find vertical asymptotes", "Find horizontal and oblique asymptotes, including by division"]],
        ["Sketching", ["Find intersections with the axes and stationary points", "Sketch a rational function with numerator and denominator of degree at most 2"]],
        ["Range and inequalities", ["Find the set of values a curve takes, using a discriminant", "Solve an inequality using the graph"]],
        ["Related graphs", ["Sketch y = |f(x)|, y = f(|x|), y = 1/f(x) and y² = f(x) from the graph of y = f(x)"]],
      ]],
      ["Summation of series", 2, 2, [
        ["Standard results", ["Use the formulae for Σr, Σr² and Σr³"]],
        ["Method of differences", ["Express a term as a difference, often with partial fractions, and sum a series by cancellation"]],
        ["Convergence", ["Decide whether a series converges and find its sum to infinity"]],
      ]],
      ["Matrices", 3, 2, [
        ["Matrix algebra", ["Add and multiply matrices, and use the zero and identity matrices", "Use that matrix multiplication is not commutative, and (AB)⁻¹ = B⁻¹A⁻¹"]],
        ["Determinants and inverses", ["Find the determinant of a 2 × 2 or 3 × 3 matrix", "Find the inverse of a non-singular 2 × 2 or 3 × 3 matrix"]],
        ["Transformations", ["Describe or find the matrix of a rotation, reflection, enlargement, stretch or shear in two dimensions", "Combine transformations as products of matrices", "Use the determinant as the area scale factor"]],
        ["Invariance", ["Find invariant points and invariant lines of a transformation"]],
      ]],
      ["Polar coordinates", 2, 2, [
        ["Polar and Cartesian", ["Convert between polar and Cartesian equations"]],
        ["Sketching polar curves", ["Sketch a polar curve, showing symmetry, the greatest value of r and tangents at the pole"]],
        ["Areas", ["Find the area of a region bounded by a polar curve using ½∫r² dθ"]],
      ]],
      ["Vectors", 3, 3, [
        ["Planes", ["Write the equation of a plane in vector or Cartesian form", "Use the vector product to find a normal"]],
        ["Intersections", ["Find where a line meets a plane", "Find the line of intersection of two planes"]],
        ["Angles", ["Find the angle between a line and a plane, or between two planes"]],
        ["Distances", ["Find the perpendicular distance from a point to a plane or to a line", "Find the shortest distance between two skew lines"]],
      ]],
      ["Proof by induction", 2, 2, [
        ["Induction", ["Prove a summation result by induction", "Prove a divisibility result by induction", "Prove a result about matrix powers or nth derivatives by induction", "Prove an inequality, or a result about a sequence, by induction"]],
      ]],
    ]),
    buildPaper("9231", "2", "Further Pure Mathematics 2", 120, 75, [
      ["Hyperbolic functions", 2, 2, [
        ["Definitions and graphs", ["Define sinh, cosh and tanh with exponentials and sketch their graphs"]],
        ["Identities and equations", ["Prove and use hyperbolic identities", "Solve equations involving hyperbolic functions"]],
        ["Inverse functions", ["Use the logarithmic forms of the inverse hyperbolic functions"]],
      ]],
      ["Matrices", 2, 3, [
        ["Eigenvalues and eigenvectors", ["Find eigenvalues and eigenvectors of a 2 × 2 or 3 × 3 matrix"]],
        ["Diagonalisation", ["Write A = PDP⁻¹ and use it to find powers of A"]],
        ["Cayley–Hamilton", ["Use the characteristic equation and the Cayley–Hamilton theorem, for example to find an inverse"]],
        ["Systems of equations", ["Solve three linear equations in three unknowns, decide whether they are consistent, and interpret them as planes"]],
      ]],
      ["Differentiation", 2, 2, [
        ["Implicit and parametric", ["Find first and second derivatives of implicit functions", "Find first and second derivatives of parametric functions"]],
        ["Special functions", ["Differentiate hyperbolic, inverse trigonometric and inverse hyperbolic functions"]],
        ["Maclaurin series", ["Find the Maclaurin series of a function, up to a given term"]],
      ]],
      ["Integration", 3, 3, [
        ["Standard integrals", ["Integrate hyperbolic functions", "Use integrals that give inverse trigonometric or inverse hyperbolic functions, with substitution"]],
        ["Reduction formulae", ["Derive and use a reduction formula"]],
        ["Limits of sums", ["Use rectangles to estimate or bound an area, or the sum of a series"]],
        ["Arc length", ["Find the arc length of a curve in Cartesian or parametric form"]],
      ]],
      ["Complex numbers", 3, 3, [
        ["De Moivre's theorem", ["Prove and use de Moivre's theorem", "Express sin nθ, cos nθ or tan nθ in powers, and powers in multiple angles"]],
        ["Series", ["Sum a trigonometric series using complex exponentials"]],
        ["Roots", ["Find the nth roots of unity and of a complex number, and use them geometrically"]],
      ]],
      ["Differential equations", 3, 2, [
        ["First order", ["Solve a first-order linear equation with an integrating factor"]],
        ["Second order", ["Find the complementary function of a second-order equation with constant coefficients", "Find a particular integral and the general solution", "Use initial conditions to find a particular solution"]],
        ["Substitutions", ["Use a given substitution to reduce an equation to a standard form"]],
      ]],
    ]),
    buildPaper("9231", "3", "Further Mechanics", 90, 50, [
      ["Motion of a projectile", 2, 2, [
        ["Projectile motion", ["Find time of flight, greatest height and range", "Find and use the Cartesian equation of the trajectory", "Find the angles of projection for a projectile to pass through a point"]],
      ]],
      ["Equilibrium of a rigid body", 3, 3, [
        ["Centres of mass", ["Find the centre of mass of a uniform lamina, solid or composite body"]],
        ["Equilibrium", ["Use moments and resolving for a rigid body in equilibrium", "Decide whether a body slides or topples first", "Find the position of a suspended body in equilibrium"]],
      ]],
      ["Circular motion", 3, 3, [
        ["Horizontal circles", ["Solve problems on motion in a horizontal circle, such as a conical pendulum"]],
        ["Vertical circles", ["Use energy and forces for motion in a vertical circle", "Find where a particle leaves a surface or a string becomes slack"]],
      ]],
      ["Hooke's law", 2, 2, [
        ["Elastic strings and springs", ["Use T = λx / l for tension or thrust", "Use elastic potential energy λx² / 2l with energy conservation"]],
      ]],
      ["Linear motion under a variable force", 2, 3, [
        ["Variable forces", ["Set up and solve a differential equation for motion with a force depending on t, x or v", "Use a = v dv/dx for a force depending on position or velocity"]],
      ]],
      ["Momentum", 2, 2, [
        ["Impulse and impact", ["Use impulse and conservation of momentum", "Use Newton's experimental law for direct impact", "Solve oblique impact of a sphere with a surface or another sphere", "Find the loss of kinetic energy in an impact"]],
      ]],
    ]),
    buildPaper("9231", "4", "Further Probability & Statistics", 90, 50, [
      ["Continuous random variables", 3, 2, [
        ["Density and distribution", ["Use a probability density function and find constants", "Find and use the cumulative distribution function"]],
        ["Summary measures", ["Find the median, quartiles or percentiles", "Find expectation and variance, and E(g(X))"]],
        ["Functions of a variable", ["Find the distribution of Y = g(X)"]],
      ]],
      ["Inferential statistics", 3, 3, [
        ["One sample", ["Carry out a t-test for a population mean", "Find a t confidence interval for a population mean"]],
        ["Two samples", ["Carry out a paired t-test", "Carry out a two-sample t-test with a pooled variance", "Carry out a two-sample z-test for large samples", "Find a confidence interval for a difference in means"]],
      ]],
      ["Chi-squared tests", 2, 2, [
        ["Goodness of fit", ["Carry out a goodness-of-fit test for a given distribution, combining classes where needed"]],
        ["Contingency tables", ["Carry out a test for independence in a contingency table"]],
      ]],
      ["Non-parametric tests", 2, 2, [
        ["Tests", ["Carry out a sign test", "Carry out a Wilcoxon signed-rank test, single-sample or paired", "Carry out a Wilcoxon rank-sum test", "Use normal approximations for large samples"]],
      ]],
      ["Probability generating functions", 2, 3, [
        ["Generating functions", ["Find and use the probability generating function of a distribution", "Find the mean and variance from a generating function", "Use the generating function of a sum of independent variables"]],
      ]],
    ]),
  ],
};
