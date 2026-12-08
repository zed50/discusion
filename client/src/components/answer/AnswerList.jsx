import React from "react";
import { Link } from "react-router-dom";
import ReportButton from "../ReportButton";
import { useLanguage } from "../../i18n/LanguageContext";

function AnswerList({ answers }) {
    const { t } = useLanguage();
    if (!answers || answers.length === 0) {
        return <p className="empty-state">{t("No answers yet.")}</p>;
    }

    return (
        <div className="answer-list">
            <h4 className="section-title">{t("Answers:")}</h4>
            {answers.map((ans) => (
                <div key={ans.id} className="answer-card">
                    <p className="answer-content">{ans.content}</p>
                    {/* display image/video if provided */}
                    {ans.image_path && (
                        <div className="media-container">
                            <img
                                src={`/uploads/${ans.image_path}`}
                                alt={t("Uploaded image")}
                                className="uploaded-image"
                            />
                        </div>
                    )}
                    {ans.video_path && (
                        <div className="media-container">
                            <video
                                controls
                                src={`/uploads/${ans.video_path}`}
                                className="uploaded-video"
                            />
                        </div>
                    )}
                    <div className="answer-meta">
                        <small className="author-tag">
                            {t("By:")}{" "}
                            {ans.user_id ? (
                                <Link to={`/users/${ans.user_id}`} className="answer-author-link">
                                    {ans.full_name || ans.username || t("Community member")}
                                </Link>
                            ) : (
                                ans.full_name || ans.username || t("Community member")
                            )}
                        </small>
                        <ReportButton itemType="answer" />
                    </div>
                </div>
            ))}
        </div>
    );
}

export default AnswerList;








































































































































// import React from "react";

// function AnswerList({ answers }) {
//     if (!answers || answers.length === 0) {
//         return <p style={{ color: "#888", fontStyle: "italic" }}>No answers yet. Be the first to answer!</p>;
//     }

//     return (
//         <div style={{ marginTop: "20px" }}>
//             <h4 style={{ marginBottom: "10px" }}>Answers:</h4>
//             {answers.map((ans) => (
//                 <div 
//                     key={ans.id} 
//                     style={{ 
//                         padding: "12px", 
//                         borderBottom: "1px solid #eee", 
//                         backgroundColor: "#fff",
//                         marginBottom: "10px",
//                         borderRadius: "5px"
//                     }}
//                 >
//                     {/* The Answer Text */}
//                     <p style={{ margin: "0 0 8px 0", color: "#333" }}>{ans.content}</p>
                    
//                     {/* The User Info Bar */}
//                     <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: "10px" }}>
//                         <span style={{ 
//                             fontSize: "12px", 
//                             backgroundColor: "#e2e8f0", 
//                             padding: "2px 8px", 
//                             borderRadius: "10px",
//                             color: "#4a5568",
//                             fontWeight: "bold"
//                         }}>
//                             By: {ans.username || "Anonymous"} 
//                         </span>
                        
//                         {ans.created_at && (
//                             <small style={{ color: "#aaa", fontSize: "11px" }}>
//                                 {new Date(ans.created_at).toLocaleDateString()}
//                             </small>
//                         )}
//                     </div>
//                 </div>
//             ))}
//         </div>
//     );
// }

// export default AnswerList;