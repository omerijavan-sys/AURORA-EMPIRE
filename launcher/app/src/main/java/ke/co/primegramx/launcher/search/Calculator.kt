package ke.co.primegramx.launcher.search

import java.math.BigDecimal
import java.math.MathContext

/** Answers sums typed into search, such as "1250*12" or "(3+4)/2". Pure Kotlin. */
object Calculator {
    private val Allowed = Regex("[0-9+\\-*/().% ]+")

    /** The result as text, or null if the query isn't a sum. */
    fun evaluate(query: String): String? {
        val expression = query.trim().replace('x', '*').replace('×', '*').replace('÷', '/').replace(",", "")
        if (expression.length > 100 || !Allowed.matches(expression)) return null
        // A lone number is not a sum.
        if (expression.trimStart('-', ' ').none { it in "+-*/%" }) return null
        val parser = Parser(expression.replace(" ", ""))
        val value = try {
            parser.sum().also { if (!parser.finished) return null }
        } catch (e: IllegalArgumentException) {
            return null
        } catch (e: ArithmeticException) {
            return null
        }
        return value.round(MathContext(12)).stripTrailingZeros().toPlainString()
    }

    private class Parser(private val text: String) {
        private var position = 0
        private var depth = 0
        val finished get() = position == text.length

        private fun peek() = text.getOrNull(position)

        private fun eat(symbol: Char): Boolean = (peek() == symbol).also { if (it) position++ }

        fun sum(): BigDecimal {
            var value = product()
            while (true) {
                value = when {
                    eat('+') -> value.add(product())
                    eat('-') -> value.subtract(product())
                    else -> return value
                }
            }
        }

        private fun product(): BigDecimal {
            var value = factor()
            while (true) {
                value = when {
                    eat('*') -> value.multiply(factor(), MathContext.DECIMAL64)
                    eat('/') -> value.divide(factor(), MathContext.DECIMAL64)
                    else -> return value
                }
            }
        }

        private fun factor(): BigDecimal {
            require(++depth < 40)
            val value = when {
                eat('-') -> factor().negate()
                eat('(') -> sum().also { require(eat(')')) }
                else -> number()
            }
            depth--
            return if (eat('%')) value.movePointLeft(2) else value
        }

        private fun number(): BigDecimal {
            val start = position
            while (peek()?.let { it.isDigit() || it == '.' } == true) position++
            return text.substring(start, position).toBigDecimal() // throws if empty or malformed
        }
    }
}
