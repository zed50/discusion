import React, { useState, useEffect } from "react";
import { fetchQuestions } from "../../api/questionAPI";
import QuestionDetail from "./QuestionDetail"; 
import { useLanguage } from "../../i18n/LanguageContext";

function QuestionList({ refresh, currentUser }) {
    const { t } = useLanguage();
    const [questions, setQuestions] = useState([]);
    const [expandedQuestionId, setExpandedQuestionId] = useState(null);
    const [error, setError] = useState(null); // Track if the server fails

    const loadQuestions = async () => {
        try {
            const data = await fetchQuestions();
            
            // FIX: Only set questions if the data is actually an Array
            if (Array.isArray(data)) {
                setQuestions(data);
                setError(null);
            } else {
                // If backend sends an error object instead of a list
                setQuestions([]);
                setError(t("The server sent an invalid response."));
            }
        } catch (error) {
            console.error("Failed to load questions:", error);
            setError(t("Could not connect to the server."));
        }
    };

    useEffect(() => {
        loadQuestions();
    }, [refresh]);

    const handleToggle = (id) => {
        setExpandedQuestionId(expandedQuestionId === id ? null : id);
    };

    // --- RENDER LOGIC ---

    // 1. Show error message if the 500 error happens
    if (error) {
        return <p className="error-message">{t("Error: {error}", { error })}</p>;
    }

    // 2. Show empty state if no questions exist
    if (questions.length === 0) {
        return <p className="empty-state">{t("No questions found.")}</p>;
    }

    return (
        <div className="question-list">
            <h2 className="section-title">{t("All Questions")}</h2>
            {questions.map((q) => (
                <div key={q.id} className="question-card">
                    <div 
                        onClick={() => handleToggle(q.id)} 
                        className={`question-header ${expandedQuestionId === q.id ? 'expanded' : ''}`}
                    >
                        <h3 className="question-title">{q.title}</h3>
                        <p className="question-meta">
                            {t("Posted by:")} <strong>{q.author || t("Unknown")}</strong>
                        </p>
                        <small className="toggle-text">
                            {t(expandedQuestionId === q.id ? "▲ Hide Answers" : "▼ View Answers & Details")}
                        </small>
                    </div>

                    {expandedQuestionId === q.id && (
                        <div className="question-details">
                            <QuestionDetail question={q} currentUser={currentUser} />
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
}

export default QuestionList;














































































































/*import React, { useState, useEffect } from "react";
import { fetchQuestions } from "../../api/questionAPI";

function QuestionList({ onSelectQuestion, refresh }) {
    const [questions, setQuestions] = useState([]);

    const loadQuestions = async () => {
        try {
            const data = await fetchQuestions();
            setQuestions(data);
        } catch (error) {
            console.error("Failed to load questions:", error);
        }
    };

    // This is the critical part! 
    // It must have [refresh] to trigger when AskQuestion finishes.
    useEffect(() => {
        loadQuestions();
    }, [refresh]); 

    if (questions.length === 0) {
        return <p>No questions found</p>;
    }

    return (
        <div>
            <h2>All Questions</h2>
            {questions.map((q) => (
                <div 
                    key={q.id} 
                    onClick={() => onSelectQuestion(q)} 
                    style={{ cursor: "pointer", border: "1px solid #ccc", padding: "10px", margin: "10px 0" }}
                >
                    <h3>{q.title}</h3>
                </div>
            ))}
        </div>
    );
}

export default QuestionList;*/