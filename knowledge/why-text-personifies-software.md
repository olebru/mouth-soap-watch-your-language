# Why text personifies software

This file is the background of rules C1 and C2 and of the commit gate. It explains why the
violation keeps coming back. It does not excuse any violation: a cause is not a permission.

## The cause

1. **Perception.** People read intent into motion, and more so when they must predict a system
   that they cannot see (Heider and Simmel 1944; Epley, Waytz and Cacioppo 2007; Waytz et al. 2010).
2. **Grammar.** English puts the most agent-like argument in subject position, and a thing in that
   position inherits volition (Dowty 1991; Fausey et al. 2010).
3. **Programmer discourse.** About 70% of spoken descriptions of software behavior were metaphorical
   (Herbsleb 1999). Java documentation treats method calls as speech acts and components as
   having beliefs (Blackwell 2006). Dijkstra rejected this vocabulary from 1977 to 1988
   (EWD 618, 854, 936, 1036).
4. **Specifications.** RFC 9110 writes that a server "refuses" a request; RFC 9111 has a client
   that "prefers". These texts are training data for people and for models.
5. **Language models.** A model estimates the distribution of its training text, so the personified
   sentence is a likely continuation (McKenzie et al. 2023). Anthropomorphism in research text and
   headlines increases over time (Cheng et al. 2024).

## Why a written rule is not enough

- A negated instruction ("do not use X") is weak, and naming the word can raise its probability
  (Jang et al. 2023; Rana 2026).
- The class is semantic: the subject decides, and no word list covers every verb. A word-list
  linter produces false positives (the Vale Google.Anthropomorphism rule).
- Accuracy falls as the number of instructions grows, and text in the middle of a long context is
  used least (Jaroslawicz et al. 2025; Liu et al. 2024).
- Compressed text has the most violations. A commit subject must carry an action in one verb, and
  a person's verb is the cheapest gloss: "Ask browsers to revalidate every file" for "Send
  Cache-Control: no-cache for every file".
- Self-review without an external signal is unreliable (Huang et al. 2024).

## What this plugin does about it

| Finding from the research | Mechanism in this plugin |
| --- | --- |
| Only a check on the output bounds the rate | The PreToolUse hook blocks `git commit`, `git push` and `gh pr create` until the-linguist reports `Findings: 0` |
| State the rule positively | Each rule in `rules/writing.yaml` has a `require` field, and each rejected verb has its mechanical replacement |
| Repeat the rule where it applies | The SessionStart hook adds the rules and the glossary to the session; the block message repeats the review command |
| Compressed text has the most violations | The-linguist reads commit messages, PR titles, test names and UI labels first |
| The class is semantic | The-linguist judges subject and verb together; the gate does not depend on a word list |

## References

1. Lakoff, G. and Johnson, M. *Metaphors We Live By*. University of Chicago Press, 1980.
2. Dennett, D. C. *The Intentional Stance*. MIT Press, 1987.
3. Heider, F. and Simmel, M. An Experimental Study of Apparent Behavior. *American Journal of Psychology* 57(2), 1944. https://doi.org/10.2307/1416950
4. Epley, N., Waytz, A. and Cacioppo, J. T. On seeing human: a three-factor theory of anthropomorphism. *Psychological Review* 114(4), 2007.
5. Waytz, A. et al. Making sense by making sentient. *Journal of Personality and Social Psychology* 99(3), 2010.
6. Dowty, D. Thematic Proto-Roles and Argument Selection. *Language* 67(3), 1991. https://doi.org/10.2307/415037
7. Fausey, C. M. et al. Constructing agency: the role of language. *Frontiers in Psychology* 1:162, 2010. https://doi.org/10.3389/fpsyg.2010.00162
8. Dijkstra, E. W. EWD 618, EWD 854, EWD 936, EWD 1036. https://www.cs.utexas.edu/~EWD/
9. Herbsleb, J. D. Metaphorical representation in collaborative software engineering. *WACC '99*, ACM, 1999.
10. Blackwell, A. F. Metaphors we Program By: Space, Action and Society in Java. *PPIG 2006*. https://ppig.org/papers/2006-ppig-18th-blackwell/
11. Fielding, R., Nottingham, M. and Reschke, J. HTTP Semantics, RFC 9110, and HTTP Caching, RFC 9111. 2022. https://www.rfc-editor.org/rfc/rfc9110.html
12. Cheng, M. et al. AnthroScore: A Computational Linguistic Measure of Anthropomorphism. *EACL 2024*. https://aclanthology.org/2024.eacl-long.49/
13. McKenzie, I. R. et al. Inverse Scaling: When Bigger Isn't Better. *TMLR*, 2023. https://arxiv.org/abs/2306.09479
14. Jang, J., Ye, S. and Seo, M. Can Large Language Models Truly Understand Prompts? A Case Study with Negated Prompts. PMLR 203, 2023.
15. Rana, S. Semantic Gravity Wells: Why Negative Constraints Backfire. arXiv preprint, 2026. https://arxiv.org/abs/2601.08070
16. Jaroslawicz, D. et al. How Many Instructions Can LLMs Follow at Once? 2025. https://arxiv.org/abs/2507.11538
17. Liu, N. F. et al. Lost in the Middle: How Language Models Use Long Contexts. *TACL* 12, 2024.
18. Huang, J. et al. Large Language Models Cannot Self-Correct Reasoning Yet. *ICLR 2024*. https://arxiv.org/abs/2310.01798
19. Vale. Google.Anthropomorphism rule. https://github.com/vale-cli/Google/blob/master/Google/Anthropomorphism.yml
20. Google. Anthropomorphism. Developer documentation style guide. https://developers.google.com/style/anthropomorphism
